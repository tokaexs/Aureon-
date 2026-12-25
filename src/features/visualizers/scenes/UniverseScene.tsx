import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { toast } from '@/components/liquid-glass/glass-toast';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { ArtworkPalette, PerformanceMode } from '@/types/cleflyric';
import { audioEngine } from '@/utils/audioAnalyser';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  syncPlaybackClock,
} from '@/utils/playbackClock';

/**
 * CLEFLYRIC — 3D MODE · "Glass Player in the Neon Dark" (Premium edition)
 *
 * Combines the user's premium layer (cinematic intro, specular sweep,
 * layered parallax frames, edge LEDs, NOW PLAYING typography hierarchy,
 * knurled volume knob + 24-LED ring, peak-hold caps, floor light spill,
 * anamorphic streaks, god-rays, dust motes, and palette accenting) with
 * CLEFLYRIC's stability, crispness, and live playback/audio wiring.
 */
interface TrackInfo {
  title: string;
  artist: string;
  albumArt?: string;
  duration?: number;
  position?: number;
}

interface SceneProps {
  palette: ArtworkPalette;
  intensity: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  lowPerformance: boolean;
  beatSync?: boolean;
  bands?: ArrayLike<number>;
  track?: TrackInfo;
  volume?: number;
  onTogglePlay?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeek?: (fraction: number) => void;
  onVolumeChange?: (v: number) => void;
}

const CAMERA_RIG = true;
const BANDS = 64;
const FLOOR_Y = -2.0;

const MAGENTA = '#ff2bb8';
const CYAN = '#00d9ff';
const VIOLET = '#7a4dff';
const AMBER = '#ffb45e';

/* -------------------------------------------------------------------------- */
/*  Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

interface Audio {
  bands: Float32Array;
  bass: number;
  mid: number;
  high: number;
  beat: number;
  downbeat: number;
  reactive: number;
  sinceBeat: number;
  prevBass: number;
  lastDownbeatIndex: number;
}
type AudioRef = React.MutableRefObject<Audio>;
type NumRef = React.MutableRefObject<number>;

const ease = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);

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

function gradientColor(stops: string[], t: number, out: THREE.Color) {
  const n = stops.length - 1;
  const x = Math.min(Math.max(t, 0), 1) * n;
  const k = Math.min(Math.floor(x), n - 1);
  const a = new THREE.Color(stops[k]);
  const b = new THREE.Color(stops[k + 1]);
  return out.copy(a).lerp(b, x - k);
}

function accentFrom(palette: ArtworkPalette) {
  const p = (palette ?? {}) as unknown as Record<string, unknown>;
  const list = Array.isArray(p.colors) ? (p.colors as unknown[]) : [];
  const raw =
    ['primary', 'dominant', 'vibrant', 'accent'].map((k) => p[k]).find((v) => typeof v === 'string') ??
    list[0];
  const c = new THREE.Color(VIOLET);
  if (typeof raw === 'string' && /^(#|rgb|hsl)/i.test(raw.trim())) c.set(raw.trim());
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(hsl.s, 0.7), Math.min(Math.max(hsl.l, 0.5), 0.62));
  return c;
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

let sheenTex: THREE.CanvasTexture | null = null;
function getSheenTexture() {
  if (sheenTex) return sheenTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.12)');
  g.addColorStop(0.6, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  sheenTex = new THREE.CanvasTexture(c);
  sheenTex.colorSpace = THREE.SRGBColorSpace;
  return sheenTex;
}

let streakTex: THREE.CanvasTexture | null = null;
function getStreakTexture() {
  if (streakTex) return streakTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.translate(256, 32);
  ctx.scale(1, 0.1);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-256, -256, 512, 512);
  streakTex = new THREE.CanvasTexture(c);
  streakTex.colorSpace = THREE.SRGBColorSpace;
  return streakTex;
}

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function slabGeo(w: number, h: number, r: number, depth: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(roundedRect(w, h, r), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 8,
    curveSegments: 24,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

function uvShapeGeo(w: number, h: number, r: number) {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), 24);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  }
  return g;
}

function outline(w: number, h: number, r: number, color: string, opacity: number) {
  const pts = roundedRect(w, h, r).getPoints(96);
  const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)));
  return new THREE.LineLoop(
    g,
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
}

function emitInstanceColor(mat: THREE.MeshStandardMaterial, k: number) {
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
         totalEmissiveRadiance += vColor * ${k.toFixed(2)};
       #endif`
    );
  };
  mat.customProgramCacheKey = () => `emitInstance${k}`;
}

type Dragger = { setPointerCapture?: (id: number) => void; releasePointerCapture?: (id: number) => void };
const capture = (e: ThreeEvent<PointerEvent>) =>
  (e.target as unknown as Dragger).setPointerCapture?.(e.pointerId);
const release = (e: ThreeEvent<PointerEvent>) =>
  (e.target as unknown as Dragger).releasePointerCapture?.(e.pointerId);

const hoverProps = {
  onPointerOver: () => {
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: () => {
    document.body.style.cursor = '';
  },
};

const fmt = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* -------------------------------------------------------------------------- */
/*  Environment, sky, floor                                                    */
/* -------------------------------------------------------------------------- */

function StudioEnvironment() {
  const { gl, scene } = useThree();

  useLayoutEffect(() => {
    const env = new THREE.Scene();
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];

    const basic = (c: string, k: number, side: THREE.Side = THREE.DoubleSide) => {
      const m = new THREE.MeshBasicMaterial({
        color: new THREE.Color(c).multiplyScalar(k),
        side,
        toneMapped: false,
      });
      mats.push(m);
      return m;
    };
    const panel = (w: number, h: number, pos: [number, number, number], m: THREE.Material) => {
      const g = new THREE.PlaneGeometry(w, h);
      geos.push(g);
      const p = new THREE.Mesh(g, m);
      p.position.set(...pos);
      p.lookAt(0, 0, 0);
      env.add(p);
    };

    const roomGeo = new THREE.BoxGeometry(44, 26, 44);
    geos.push(roomGeo);
    env.add(new THREE.Mesh(roomGeo, basic('#07050f', 1, THREE.BackSide)));

    panel(18, 6, [0, 12, 4], basic('#ffffff', 8));
    panel(3, 18, [-13, 2, 3], basic(MAGENTA, 11));
    panel(3, 18, [13, 2, 3], basic(CYAN, 11));
    panel(24, 2.4, [0, 5, -15], basic(VIOLET, 9));
    panel(6, 12, [-11, 3, 9], basic(AMBER, 7));
    panel(18, 1.4, [0, -2, 15], basic('#ffffff', 3));
    panel(26, 26, [0, -12, 0], basic(VIOLET, 0.5));
    panel(2, 2, [-7, 8, 8], basic('#ffffff', 18));
    panel(2, 2, [8, 6, -6], basic(MAGENTA, 16));
    panel(2, 2, [-9, 1, -9], basic(CYAN, 16));

    const pmrem = new THREE.PMREMGenerator(gl);
    const rt = pmrem.fromScene(env, 0.02, 0.1, 120);
    scene.environment = rt.texture;

    return () => {
      if (scene.environment === rt.texture) scene.environment = null;
      rt.dispose();
      pmrem.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    };
  }, [gl, scene]);

  return null;
}

function Sky({ audio }: { audio: AudioRef }) {
  const uniforms = useMemo(() => ({ uBass: { value: 0 } }), []);
  useFrame(() => {
    uniforms.uBass.value = audio.current.bass;
  });
  return (
    <mesh renderOrder={-10}>
      <sphereGeometry args={[70, 32, 24]} />
      <shaderMaterial
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        vertexShader={/* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`}
        fragmentShader={/* glsl */ `
          uniform float uBass;
          varying vec3 vDir;
          void main() {
            float h = vDir.y;
            vec3 top = vec3(0.008, 0.006, 0.024);
            vec3 mid = vec3(0.032, 0.016, 0.088);
            vec3 hor = vec3(0.075, 0.025, 0.145);
            vec3 bot = vec3(0.01, 0.006, 0.024);
            vec3 col = mix(bot, hor, smoothstep(-0.22, -0.02, h));
            col = mix(col, mid, smoothstep(-0.02, 0.28, h));
            col = mix(col, top, smoothstep(0.24, 0.92, h));
            col += vec3(0.38, 0.12, 0.52) * exp(-pow((h - 0.02) * 7.5, 2.0)) * (0.09 + uBass * 0.12);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`}
      />
    </mesh>
  );
}

function createMirrorShader(blurRadius: number) {
  return {
    name: `GlossyMirror_${blurRadius}`,
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uDownbeat: { value: 0 },
      uAccent: { value: new THREE.Color(VIOLET) },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec2 vP;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      #define BLUR_RADIUS ${blurRadius}
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float uDownbeat;
      uniform vec3 uAccent;
      varying vec4 vUv;
      varying vec2 vP;
      void main() {
        vec2 p = vUv.xy / vUv.w;
        float r = length(vP);
        float b = 0.0005 + r * 0.00025;
        vec3 acc = vec3(0.0);
        float ws = 0.0;
        for (int i = -BLUR_RADIUS; i <= BLUR_RADIUS; i++) {
          for (int j = -BLUR_RADIUS; j <= BLUR_RADIUS; j++) {
            float w = exp(-float(i * i + j * j) * 0.35);
            acc += texture2D(tDiffuse, p + vec2(float(i), float(j)) * b).rgb * w;
            ws += w;
          }
        }
        acc /= max(ws, 0.001);
        float fade = smoothstep(22.0, 1.5, r);
        float rimDist = abs(r - (1.8 + (1.0 - clamp(uDownbeat, 0.0, 1.3)) * 8.5));
        float rimWave = exp(-pow(rimDist * 0.42, 2.0)) * uDownbeat * 0.16 * fade;
        vec3 col = acc * color * fade * (0.8 + uDownbeat * 0.12) + uAccent * rimWave + vec3(0.008, 0.004, 0.02);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
}

function MirrorFloor({
  performanceMode,
  audio,
  accent,
}: {
  performanceMode: PerformanceMode;
  audio: AudioRef;
  accent: THREE.Color;
}) {
  const reflector = useMemo(() => {
    const size = performanceMode === 'high' ? 1280 : performanceMode === 'balanced' ? 768 : 384;
    const blurRadius = performanceMode === 'high' ? 2 : performanceMode === 'balanced' ? 1 : 0;
    const r = new Reflector(new THREE.PlaneGeometry(60, 60), {
      textureWidth: size,
      textureHeight: size,
      clipBias: 0.003,
      color: new THREE.Color('#c4bfe8'),
      shader: createMirrorShader(blurRadius),
    });
    r.rotation.x = -Math.PI / 2;
    r.position.y = FLOOR_Y;
    return r;
  }, [performanceMode]);

  useFrame(() => {
    const mat = reflector.material as THREE.ShaderMaterial;
    if (mat.uniforms?.uDownbeat) mat.uniforms.uDownbeat.value = audio.current.downbeat;
    if (mat.uniforms?.uAccent) (mat.uniforms.uAccent.value as THREE.Color).copy(accent);
  });

  useLayoutEffect(
    () => () => {
      reflector.getRenderTarget().dispose();
      (reflector.material as THREE.Material).dispose();
      reflector.geometry.dispose();
    },
    [reflector]
  );

  return <primitive object={reflector} />;
}

const WALL_STOPS = ['#00e5ff', '#1f8bff', '#6a4dff', '#c02cff', '#ff2bb8', '#ff5a7a', '#ff9a4a'];

function FloorGrid() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 vP;
          void main() {
            vP = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP;
          void main() {
            vec2 g = abs(fract(vP * 0.55 - 0.5) - 0.5) / fwidth(vP * 0.55);
            float line = 1.0 - min(min(g.x, g.y), 1.0);
            float dist = length(vP);
            float fade = smoothstep(26.0, 2.5, dist);
            float alpha = line * fade * 0.075;
            gl_FragColor = vec4(vec3(0.55, 0.48, 0.98) * alpha, alpha);
            #include <colorspace_fragment>
          }`,
      }),
    []
  );

  useLayoutEffect(() => () => mat.dispose(), [mat]);

  return (
    <mesh position={[0, FLOOR_Y + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} material={mat}>
      <planeGeometry args={[56, 56]} />
    </mesh>
  );
}

/** Coloured light spilling from the wall onto the mirror floor + accent pool under the player. */
function FloorLight({ audio, accent }: { audio: AudioRef; accent: THREE.Color }) {
  const glow = useMemo(() => getGlowTexture(), []);
  const poolRef = useRef<THREE.Mesh>(null);
  const stripRef = useRef<THREE.Mesh>(null);

  const stripTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    WALL_STOPS.forEach((col, i) => g.addColorStop(i / (WALL_STOPS.length - 1), col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 128);
    ctx.globalCompositeOperation = 'destination-in';
    const m = ctx.createLinearGradient(0, 0, 0, 128);
    m.addColorStop(0, 'rgba(0,0,0,1)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = m;
    ctx.fillRect(0, 0, 512, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => stripTex.dispose(), [stripTex]);

  useFrame(() => {
    const a = audio.current;
    const gate = a.reactive;
    if (poolRef.current) {
      const mat = poolRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.16 + (a.bass * 0.22 + a.downbeat * 0.12) * gate;
      const sx = 11 + a.downbeat * 1.15;
      const sy = 5.5 + a.downbeat * 0.55;
      poolRef.current.scale.set(sx, sy, 1);
    }
    if (stripRef.current) {
      (stripRef.current.material as THREE.MeshBasicMaterial).opacity =
        0.18 + (a.bass * 0.2 + a.downbeat * 0.1) * gate;
    }
  });

  return (
    <>
      <mesh ref={stripRef} position={[0, FLOOR_Y + 0.008, -1.4]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[19.5, 3.4]} />
        <meshBasicMaterial
          map={stripTex}
          transparent
          opacity={0.2}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={poolRef} position={[0, FLOOR_Y + 0.012, 0.2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={glow}
          color={accent}
          transparent
          opacity={0.2}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Atmosphere: bokeh, dust, god-rays, lens streaks                            */
/* -------------------------------------------------------------------------- */

function Bokeh({ count, intro }: { count: number; intro: NumRef }) {
  const { size, camera, viewport } = useThree();

  const geo = useMemo(() => {
    const r = mulberry32(11);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const ph = new Float32Array(count);
    const palette = ['#ff8a3d', '#ff2bd6', '#2de2ff', '#4d7bff', '#a65bff', '#ffd23d', '#2de2ff', '#ff2bd6'];
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (r() - 0.5) * 30;
      pos[i * 3 + 1] = FLOOR_Y + 0.3 + r() * 11;
      pos[i * 3 + 2] = -14 + r() * 19;
      c.set(palette[Math.floor(r() * palette.length)]);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      sz[i] = 0.05 + Math.pow(r(), 2.2) * 0.32;
      ph[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    return g;
  }, [count]);

  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uScale: { value: 500 }, uFade: { value: 0 } }),
    []
  );

  useFrame(({ clock }) => {
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uFade.value = ease(intro.current);
    const cam = camera as THREE.PerspectiveCamera;
    uniforms.uScale.value =
      (size.height * viewport.dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
  });

  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          attribute vec3 aColor; attribute float aSize; attribute float aPhase;
          uniform float uTime; uniform float uScale;
          varying vec3 vC; varying float vA;
          void main() {
            vec3 p = position;
            p.y += sin(uTime * 0.2 + aPhase * 30.0) * 0.12;
            p.x += cos(uTime * 0.15 + aPhase * 20.0) * 0.08;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = aSize * uScale / -mv.z;
            vC = aColor;
            vA = 0.5 + 0.5 * sin(uTime * (0.5 + aPhase * 0.9) + aPhase * 40.0);
          }`}
        fragmentShader={/* glsl */ `
          uniform float uFade;
          varying vec3 vC; varying float vA;
          void main() {
            float r = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.44, r) * (0.3 + 0.7 * smoothstep(0.2, 0.46, r));
            a *= (0.35 + 0.65 * vA) * uFade;
            gl_FragColor = vec4(vC * a, a);
            #include <colorspace_fragment>
          }`}
      />
    </points>
  );
}

function Dust({ count, move, audio }: { count: number; move: number; audio: AudioRef }) {
  const { size, camera, viewport } = useThree();
  const group = useRef<THREE.Group>(null);
  const risePhaseRef = useRef(0);

  const geo = useMemo(() => {
    const r = mulberry32(77);
    const pos = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    const phase = new Float32Array(count);
    const sz = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (r() - 0.5) * 18;
      pos[i * 3 + 1] = r() * 8;
      pos[i * 3 + 2] = -2 + r() * 11;
      speed[i] = 0.45 + r() * 0.9;
      phase[i] = r();
      sz[i] = 0.045 + r() * 0.06;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    return g;
  }, [count]);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uRise: { value: 0 },
          uOpacity: { value: 0.3 },
          uScale: { value: 500 },
          uColor: { value: new THREE.Color('#ffe9ff') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aSpeed;
          attribute float aPhase;
          attribute float aSize;
          uniform float uTime;
          uniform float uRise;
          uniform float uScale;
          varying float vFade;
          varying float vTw;
          void main() {
            vec3 p = position;
            float yRel = mod(p.y + uRise * aSpeed, 8.0);
            p.y = ${FLOOR_Y.toFixed(1)} + 0.15 + yRel;
            p.x += sin(uTime * 0.25 + aPhase * 6.2831) * 0.18;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(aSize * uScale / max(1.2, -mv.z), 1.5, 18.0);
            vFade = smoothstep(0.0, 1.2, yRel) * smoothstep(8.0, 5.8, yRel);
            vTw = 0.65 + 0.35 * sin(uTime * (1.2 + aSpeed * 1.4) + aPhase * 18.8495);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          uniform vec3 uColor;
          varying float vFade;
          varying float vTw;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            if (r > 1.0) discard;
            float glow = exp(-r * r * 3.4);
            float a = glow * vFade * vTw * uOpacity;
            gl_FragColor = vec4(uColor * a, a);
            #include <colorspace_fragment>
          }`,
      }),
    []
  );

  useLayoutEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat]
  );

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    const a = audio.current;
    const gate = a.reactive;
    const riseRate = (gate > 0 ? 0.45 + a.bass * 0.75 * gate : 0.18) * move;
    risePhaseRef.current += dt * riseRate;

    mat.uniforms.uTime.value = t;
    mat.uniforms.uRise.value = risePhaseRef.current;
    mat.uniforms.uOpacity.value = 0.24 + (a.high * 0.36 + a.downbeat * 0.1) * gate;
    const cam = camera as THREE.PerspectiveCamera;
    mat.uniforms.uScale.value =
      (size.height * viewport.dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));

    if (group.current) {
      group.current.rotation.y = Math.sin(t * 0.04) * 0.06 * move;
    }
  });

  return (
    <group ref={group}>
      <points geometry={geo} material={mat} frustumCulled={false} />
    </group>
  );
}

function makeBeamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uOp: { value: 0.3 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vT;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vT = uv.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOp;
      varying vec3 vN; varying vec3 vV; varying float vT;
      void main() {
        float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
        float a = f * mix(1.0, 0.25, vT) * uOp;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

function LightShafts({ audio, move }: { audio: AudioRef; move: number }) {
  const root = useRef<THREE.Group>(null);
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(2.3, 0.15, 17, 32, 1, true);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, 8.5);
    return g;
  }, []);
  const defs = useMemo(
    () => [
      { x: -4.5, c: MAGENTA },
      { x: -1.5, c: VIOLET },
      { x: 1.8, c: CYAN },
      { x: 4.8, c: AMBER },
    ],
    []
  );
  const mats = useMemo(() => defs.map(() => makeBeamMaterial()), [defs]);

  useFrame(({ clock }) => {
    const g = root.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const a = audio.current;
    g.children.forEach((child, i) => {
      const sway = Math.sin(t * 0.2 + i * 1.3) * 0.9 * move;
      child.lookAt(defs[i].x * 0.4 + sway, FLOOR_Y, -1);
      (mats[i].uniforms.uColor.value as THREE.Color).set(defs[i].c);
      mats[i].uniforms.uOp.value = 0.045 + a.bass * 0.075;
    });
  });

  return (
    <group ref={root}>
      {defs.map((d, i) => (
        <group key={i} position={[d.x * 1.4, 10, -4.5]}>
          <mesh geometry={geo} material={mats[i]} frustumCulled={false} />
        </group>
      ))}
    </group>
  );
}

function Streaks({ audio }: { audio: AudioRef }) {
  const tex = useMemo(() => getStreakTexture(), []);
  const a1 = useRef<THREE.Mesh>(null);
  const a2 = useRef<THREE.Mesh>(null);
  const a3 = useRef<THREE.Mesh>(null);

  useFrame(() => {
    const a = audio.current;
    const set = (m: THREE.Mesh | null, base: number, k: number) => {
      if (m) (m.material as THREE.MeshBasicMaterial).opacity = base + a.bass * k;
    };
    set(a1.current, 0.28, 0.28);
    set(a2.current, 0.28, 0.28);
    set(a3.current, 0.07, 0.08);
  });

  const mat = (c: string) => ({
    map: tex,
    color: c,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  return (
    <group position={[0, 0.7, -1.9]}>
      <mesh ref={a1} position={[-4.2, 0, 0]}>
        <planeGeometry args={[11, 1.1]} />
        <meshBasicMaterial {...mat(CYAN)} />
      </mesh>
      <mesh ref={a2} position={[4.2, 0, 0]}>
        <planeGeometry args={[11, 1.1]} />
        <meshBasicMaterial {...mat(MAGENTA)} />
      </mesh>
      <mesh ref={a3} position={[0, -0.2, -0.2]}>
        <planeGeometry args={[30, 1.8]} />
        <meshBasicMaterial {...mat('#ffffff')} />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Neon waveform wall with peak-hold caps                                     */
/* -------------------------------------------------------------------------- */

function WaveWall({
  audio,
  intro,
  count,
  width,
  z,
  maxH,
  dim,
  caps = false,
}: {
  audio: AudioRef;
  intro: NumRef;
  count: number;
  width: number;
  z: number;
  maxH: number;
  dim: number;
  caps?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const capRef = useRef<THREE.InstancedMesh>(null);
  const capY = useMemo(() => new Float32Array(count).fill(FLOOR_Y), [count]);
  const capHold = useMemo(() => new Float32Array(count), [count]);
  const capVel = useMemo(() => new Float32Array(count), [count]);
  const lastCapBoostRef = useRef(-1);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpCapCol = useMemo(() => new THREE.Color(), []);
  const capBaseColors = useMemo(() => {
    const c = new THREE.Color();
    const white = new THREE.Color('#ffffff');
    return Array.from({ length: count }, (_, i) => {
      gradientColor(WALL_STOPS, i / Math.max(1, count - 1), c);
      return c.clone().lerp(white, 0.55);
    });
  }, [count]);

  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      metalness: 0.3,
      roughness: 0.25,
      envMapIntensity: 1.1,
    });
    emitInstanceColor(m, 1.7 * dim);
    return m;
  }, [dim]);
  const capMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      gradientColor(WALL_STOPS, i / (count - 1), c);
      m.setColorAt(i, c.clone().multiplyScalar(dim));
      capRef.current?.setColorAt(i, capBaseColors[i]);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (capRef.current?.instanceColor) capRef.current.instanceColor.needsUpdate = true;
  }, [count, dim, capBaseColors]);

  useFrame((_, delta) => {
    const m = ref.current;
    if (!m) return;
    const dt = Math.min(delta, 0.05);
    const e = ease(intro.current);
    const a = audio.current;
    const bands = a.bands;
    const gate = a.reactive;
    const pitch = width / (count - 1);

    if (caps && capRef.current) {
      const capBoost = gate > 0 ? 0.85 + Math.min(0.6, a.beat * 0.35 * gate + a.downbeat * 0.2) : 0.48;
      if (Math.abs(capBoost - lastCapBoostRef.current) > 0.015) {
        lastCapBoostRef.current = capBoost;
        for (let i = 0; i < count; i++) {
          tmpCapCol.copy(capBaseColors[i]).multiplyScalar(capBoost);
          capRef.current.setColorAt(i, tmpCapCol);
        }
        if (capRef.current.instanceColor) capRef.current.instanceColor.needsUpdate = true;
      }
    }

    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      const env =
        0.2 +
        0.62 * Math.exp(-Math.pow((u - 0.3) / 0.13, 2)) +
        1.0 * Math.exp(-Math.pow((u - 0.72) / 0.09, 2)) +
        0.3 * Math.exp(-Math.pow((u - 0.5) / 0.3, 2));
      const bi = Math.min(BANDS - 1, Math.floor(u * 60));
      const v = (bands[bi] + bands[Math.min(BANDS - 1, bi + 1)]) * 0.5;
      const local = ease((intro.current * 1.4 - u * 0.4) / 1.0);
      const h = Math.max(0.02, (0.1 + Math.min(env, 1.25) * (0.3 + 0.9 * v) * maxH) * local * (0.4 + 0.6 * e));
      const x = -width / 2 + i * pitch;
      dummy.position.set(x, FLOOR_Y + h / 2, z);
      dummy.scale.set(pitch * 0.62, h, pitch * 0.62);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);

      if (caps && capRef.current) {
        const top = FLOOR_Y + h;
        if (top >= capY[i]) {
          capY[i] = top;
          capHold[i] = gate > 0 ? 0.18 : 0;
          capVel[i] = 0;
        } else if (gate === 0) {
          capY[i] += (top - capY[i]) * (1 - Math.exp(-dt * 8));
          capVel[i] = 0;
          capHold[i] = 0;
        } else if (capHold[i] > 0) {
          capHold[i] = Math.max(0, capHold[i] - dt);
        } else {
          capVel[i] = Math.min(3.6, capVel[i] + dt * 4.2);
          capY[i] = Math.max(top, capY[i] - capVel[i] * dt);
        }
        dummy.position.set(x, capY[i] + 0.07, z);
        dummy.scale.set(pitch * 0.62, 0.035, pitch * 0.62);
        dummy.updateMatrix();
        capRef.current.setMatrixAt(i, dummy.matrix);
      }
    }
    m.instanceMatrix.needsUpdate = true;
    if (caps && capRef.current) capRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        key={count}
        ref={ref}
        args={[undefined, undefined, count]}
        material={mat}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.5, 0.5, 1, 10, 1]} />
      </instancedMesh>
      {caps && (
        <instancedMesh
          key={`c${count}`}
          ref={capRef}
          args={[undefined, undefined, count]}
          material={capMat}
          frustumCulled={false}
        >
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Glass logo badge                                                           */
/* -------------------------------------------------------------------------- */

function bandGeo(halfW: number, thick: number, bow: number) {
  const r = thick / 2;
  const yc = (x: number) => bow * (1 - Math.pow(x / halfW, 2));
  const N = 48;
  const s = new THREE.Shape();
  s.moveTo(-halfW, yc(-halfW) + r);
  for (let i = 1; i <= N; i++) {
    const x = -halfW + (2 * halfW * i) / N;
    s.lineTo(x, yc(x) + r);
  }
  s.absarc(halfW, yc(halfW), r, Math.PI / 2, -Math.PI / 2, true);
  for (let i = N; i >= 0; i--) {
    const x = -halfW + (2 * halfW * i) / N;
    s.lineTo(x, yc(x) - r);
  }
  s.absarc(-halfW, yc(-halfW), r, -Math.PI / 2, Math.PI / 2, true);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 8,
    curveSegments: 24,
  });
  g.translate(0, 0, -0.025);
  return g;
}

function GlassBadge({ move, intro }: { move: number; intro: NumRef }) {
  const group = useRef<THREE.Group>(null);

  const bars = useMemo(
    () =>
      [
        { hw: 0.6, bow: 0.1, y: 0.3 },
        { hw: 0.52, bow: 0.09, y: -0.04 },
        { hw: 0.42, bow: 0.075, y: -0.35 },
      ].map((b) => ({ ...b, geo: bandGeo(b.hw, 0.1, b.bow) })),
    []
  );

  const barMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#a98bff',
        metalness: 0.15,
        roughness: 0.04,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        iridescence: 1,
        iridescenceIOR: 1.8,
        iridescenceThicknessRange: [250, 900],
        envMapIntensity: 2.4,
        emissive: '#ff2b8a',
        emissiveIntensity: 0.12,
      }),
    []
  );
  const rimMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#d7cbff',
        metalness: 1,
        roughness: 0.08,
        iridescence: 1,
        iridescenceIOR: 1.7,
        envMapIntensity: 2,
      }),
    []
  );

  // Kept calm after intro and positioned below TopModeBar to avoid overlap.
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const e = ease(intro.current);
    g.rotation.y = Math.sin(t * 0.22) * 0.12 * move + (1 - e) * Math.PI * 2;
    g.rotation.x = 0;
    g.position.y = 3.18 + (1 - e) * 0.75;
    g.scale.setScalar(0.58 * e);
  });

  return (
    <group ref={group} position={[0, 3.18, 0.6]} scale={0.58}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.93, 0.93, 0.09, 96]} />
        <meshPhysicalMaterial
          color="#0a0612"
          metalness={0.6}
          roughness={0.18}
          clearcoat={1}
          envMapIntensity={1.3}
        />
      </mesh>
      <mesh material={rimMat}>
        <torusGeometry args={[0.97, 0.06, 32, 128]} />
      </mesh>
      <mesh position={[0, 0, 0.05]}>
        <torusGeometry args={[0.86, 0.012, 8, 128]} />
        <meshBasicMaterial color="#ff4fa0" toneMapped={false} />
      </mesh>
      {bars.map((b, i) => (
        <mesh key={i} geometry={b.geo} material={barMat} position={[0, b.y, 0.07]} />
      ))}
      <pointLight position={[-1.3, 0.8, 1.6]} color="#ff2b6a" intensity={6} distance={6} />
      <pointLight position={[1.4, -0.6, 1.6]} color="#7a4dff" intensity={6} distance={6} />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Glass player                                                               */
/* -------------------------------------------------------------------------- */

const W = 8.6;
const H = 4.2;
const R = 0.42;
const DEPTH = 0.14;
const BEV = 0.05;
const FRONT = DEPTH / 2 + BEV;

const CW = 2048;
const S = CW / W;
const CH = Math.round(H * S);
const X = (u: number) => (u + W / 2) * S;
const Y = (u: number) => (H / 2 - u) * S;
const FONT = '"Inter","SF Pro Display","Segoe UI",system-ui,-apple-system,sans-serif';

const ROWS = [0.98, 0.61, 0.16, -0.27, -0.71];
const ROW_LABELS = ['80 Hz', '240 Hz', '800 Hz', '2.4 kHz', '8 kHz'];
const ROW_BANDS: [number, number][] = [
  [0, 6],
  [7, 14],
  [15, 26],
  [27, 40],
  [41, 58],
];
const ROW_STOPS = [
  ['#b44dff', '#ff3fa4', '#ff9a3d'],
  ['#ff5fa0', '#ffb03d', '#ffd84d'],
  ['#3dffa0', '#b6ff4d', '#3dd0ff'],
  ['#2de2ff', '#4dd0ff', '#7a8cff'],
  ['#8a7bff', '#b44dff', '#5a7bff'],
];
const BAR_X0 = 2.3;
const BAR_X1 = 4.15;
const BAR_N = 34;

const SEEK = { x0: -1.15, x1: 1.3, y: -0.2 };
const VOL = { x0: 2.15, x1: 3.05, y: -1.32 };
const KNOB_X = 3.72;

interface UIState {
  title: string;
  artist: string;
  pos: number;
  dur: number;
  playing: boolean;
  vol: number;
  hover?: 'prev' | 'play' | 'next' | 'seek' | 'vol' | 'mute' | null;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawUI(ctx: CanvasRenderingContext2D, ui: UIState) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  ctx.clearRect(0, 0, CW, CH);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // vertical hairline divider between info and spectrum column
  const dg = ctx.createLinearGradient(0, Y(1.5), 0, Y(-1.6));
  dg.addColorStop(0, 'rgba(255,255,255,0)');
  dg.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  dg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = dg;
  ctx.fillRect(X(1.5), Y(1.5), 2, Y(-1.6) - Y(1.5));

  // NOW PLAYING label with tiny EQ glyph
  const lx = X(-1.15);
  const ly = Y(1.0);
  (
    [
      ['#ff3fa4', 14],
      ['#00d9ff', 26],
      ['#a88bff', 19],
    ] as [string, number][]
  ).forEach(([col, h], i) => {
    ctx.fillStyle = col;
    rr(ctx, lx + i * 11, ly - h, 6, h, 3);
    ctx.fill();
  });
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = '#9188dc';
  if ('letterSpacing' in c) c.letterSpacing = '6px';
  ctx.fillText('NOW PLAYING', lx + 46, ly - 2);
  if ('letterSpacing' in c) c.letterSpacing = '0px';

  // Micro HI-RES glass badge
  const bx = lx + 305;
  ctx.fillStyle = 'rgba(155,135,255,0.14)';
  rr(ctx, bx, ly - 24, 108, 30, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,175,255,0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = `600 16px ${FONT}`;
  ctx.fillStyle = '#d4cbff';
  ctx.textAlign = 'center';
  ctx.fillText('HI-RES', bx + 54, ly - 3);
  ctx.textAlign = 'left';

  // title (auto-fit, gradient + soft glow)
  let fs = 66;
  ctx.font = `700 ${fs}px ${FONT}`;
  const maxW = 2.75 * S;
  while (ctx.measureText(ui.title).width > maxW && fs > 30) {
    fs -= 2;
    ctx.font = `700 ${fs}px ${FONT}`;
  }
  const tg = ctx.createLinearGradient(X(-1.15), 0, X(1.6), 0);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(1, '#d6cdff');
  ctx.save();
  ctx.shadowColor = 'rgba(160,140,255,0.4)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = tg;
  ctx.fillText(ui.title, X(-1.15), Y(0.58));
  ctx.restore();

  ctx.font = `500 42px ${FONT}`;
  ctx.fillStyle = '#a59fd6';
  ctx.fillText(ui.artist, X(-1.15), Y(0.24));

  // progress
  const f = ui.dur > 0 ? Math.min(Math.max(ui.pos / ui.dur, 0), 1) : 0;
  const x0 = X(SEEK.x0);
  const x1 = X(SEEK.x1);
  const sy = Y(SEEK.y);
  // subtle precision tick marks along seek bar
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i <= 20; i++) {
    const tx = x0 + ((x1 - x0) * i) / 20;
    const th = i % 5 === 0 ? 10 : 5;
    ctx.fillRect(tx - 0.75, sy + 14, 1.5, th);
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.beginPath();
  ctx.moveTo(x0, sy);
  ctx.lineTo(x1, sy);
  ctx.stroke();
  const xf = x0 + (x1 - x0) * f;
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, '#9d8bff');
  g.addColorStop(1, '#ffffff');
  ctx.save();
  ctx.shadowColor = ui.hover === 'seek' ? 'rgba(210,195,255,0.95)' : 'rgba(170,150,255,0.7)';
  ctx.shadowBlur = ui.hover === 'seek' ? 22 : 14;
  ctx.lineWidth = ui.hover === 'seek' ? 10 : 8;
  ctx.strokeStyle = g;
  ctx.beginPath();
  ctx.moveTo(x0, sy);
  ctx.lineTo(xf, sy);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#b9a8ff';
  ctx.shadowBlur = ui.hover === 'seek' ? 28 : 22;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(xf, sy, ui.hover === 'seek' ? 15 : 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.font = `500 30px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fillText(fmt(ui.pos), x0, Y(-0.42));
  ctx.textAlign = 'right';
  ctx.fillText(fmt(ui.dur), x1, Y(-0.42));
  ctx.textAlign = 'left';

  // transport
  const tri = (cx: number, cy: number, s: number, dir: 1 | -1) => {
    ctx.beginPath();
    ctx.moveTo(cx - dir * s * 0.5, cy - s * 0.62);
    ctx.lineTo(cx + dir * s * 0.5, cy);
    ctx.lineTo(cx - dir * s * 0.5, cy + s * 0.62);
    ctx.closePath();
    ctx.fill();
  };
  const ty = Y(-1.0);
  if (ui.hover === 'prev') {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(X(-0.96), ty, 0.24 * S, 0, Math.PI * 2);
    ctx.fill();
  }
  if (ui.hover === 'next') {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(X(1.05), ty, 0.24 * S, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  tri(X(-0.96) - 14, ty, 26, -1);
  tri(X(-0.96) + 14, ty, 26, -1);
  tri(X(1.05) - 14, ty, 26, 1);
  tri(X(1.05) + 14, ty, 26, 1);

  // Outer precision halo ring around play/pause
  ctx.save();
  ctx.strokeStyle = ui.hover === 'play' ? 'rgba(220,210,255,0.62)' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = ui.hover === 'play' ? 4 : 2.5;
  ctx.beginPath();
  ctx.arc(X(0.08), ty, 0.4 * S, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = ui.hover === 'play' ? 'rgba(225,215,255,0.92)' : 'rgba(200,190,255,0.65)';
  ctx.shadowBlur = ui.hover === 'play' ? 42 : 30;
  ctx.beginPath();
  ctx.arc(X(0.08), ty, (ui.hover === 'play' ? 0.345 : 0.33) * S, 0, Math.PI * 2);
  ctx.fillStyle = ui.hover === 'play' ? '#ffffff' : '#f4f2ff';
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#1a1630';
  if (ui.playing) {
    for (const dx of [-17, 17]) {
      rr(ctx, X(0.08) + dx - 7.5, ty - 23, 15, 46, 5);
      ctx.fill();
    }
  } else {
    tri(X(0.08) + 6, ty, 46, 1);
  }

  // volume
  const vy = Y(VOL.y);
  const sx = X(1.9);
  const isMuted = ui.vol <= 0.005;
  ctx.save();
  if (ui.hover === 'mute') {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(sx, vy, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = isMuted ? 'rgba(255,120,145,0.95)' : ui.hover === 'mute' ? '#ffffff' : 'rgba(255,255,255,0.85)';
  ctx.fillStyle = isMuted ? 'rgba(255,120,145,0.95)' : ui.hover === 'mute' ? '#ffffff' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sx - 14, vy - 7);
  ctx.lineTo(sx - 6, vy - 7);
  ctx.lineTo(sx + 6, vy - 16);
  ctx.lineTo(sx + 6, vy + 16);
  ctx.lineTo(sx - 6, vy + 7);
  ctx.lineTo(sx - 14, vy + 7);
  ctx.closePath();
  ctx.fill();
  if (isMuted) {
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx + 13, vy - 8);
    ctx.lineTo(sx + 25, vy + 8);
    ctx.moveTo(sx + 25, vy - 8);
    ctx.lineTo(sx + 13, vy + 8);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(sx + 6, vy, 10, -0.9, 0.9);
    ctx.stroke();
    if (ui.vol > 0.5) {
      ctx.beginPath();
      ctx.arc(sx + 6, vy, 18, -0.75, 0.75);
      ctx.stroke();
    }
  }
  ctx.restore();

  const vx0 = X(VOL.x0);
  const vx1 = X(VOL.x1);
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(255,255,255,0.26)';
  ctx.beginPath();
  ctx.moveTo(vx0, vy);
  ctx.lineTo(vx1, vy);
  ctx.stroke();
  const vxf = vx0 + (vx1 - vx0) * ui.vol;
  ctx.save();
  ctx.shadowColor = ui.hover === 'vol' ? 'rgba(215,205,255,0.9)' : 'rgba(180,165,255,0.45)';
  ctx.shadowBlur = ui.hover === 'vol' ? 16 : 8;
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(vx0, vy);
  ctx.lineTo(vxf, vy);
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#ffffff';
  ctx.arc(vxf, vy, ui.hover === 'vol' ? 13 : 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // subtle volume percentage readout
  ctx.font = `600 21px ${FONT}`;
  ctx.fillStyle = 'rgba(205,198,255,0.68)';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(ui.vol * 100)}%`, (vx0 + vx1) / 2, vy + 42);
  ctx.textAlign = 'left';

  // band labels + recessed glass spectrum wells
  ctx.font = `500 27px ${FONT}`;
  ROW_LABELS.forEach((l, i) => {
    const ry = Y(ROWS[i]);
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.fillText(l, X(1.72), ry + 10);
    ctx.fillStyle = 'rgba(8,6,22,0.32)';
    rr(ctx, X(BAR_X0 - 0.04), ry - 26, X(BAR_X1 + 0.06) - X(BAR_X0 - 0.04), 52, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(X(BAR_X0), ry - 1, X(BAR_X1 + 0.03) - X(BAR_X0), 2);
  });
}

function makeAlbumPlaceholder() {
  const w = 640;
  const h = 960;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0a0e33');
  bg.addColorStop(1, '#1b2160');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const r = mulberry32(8);
  for (let k = 0; k < 80; k++) {
    const x0 = w * (0.05 + (0.9 * k) / 80);
    const gold = k % 3 !== 0;
    ctx.beginPath();
    ctx.lineWidth = gold ? (k % 7 === 0 ? 5 : 1.8) : 3;
    ctx.strokeStyle = gold
      ? `rgba(${230 + (k % 20)},${170 + (k % 40)},${70 + (k % 30)},${0.35 + (k % 5) * 0.12})`
      : `rgba(160,150,230,${0.2 + (k % 4) * 0.08})`;
    for (let y = 0; y <= h; y += 8) {
      const x =
        x0 +
        Math.sin(y * 0.011 + k * 0.23) * w * 0.2 +
        Math.sin(y * 0.026 + k * 0.5) * w * 0.06;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255,${200 + r() * 40},${120 + r() * 60},${0.3 + r() * 0.7})`;
    ctx.fillRect(r() * w, r() * h, 1.6, 1.6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function coverFit(tex: THREE.Texture, aspect: number) {
  const img = tex.image as { width: number; height: number };
  const ia = img.width / img.height;
  if (ia > aspect) {
    tex.repeat.set(aspect / ia, 1);
    tex.offset.set((1 - aspect / ia) / 2, 0);
  } else {
    tex.repeat.set(1, ia / aspect);
    tex.offset.set(0, (1 - ia / aspect) / 2);
  }
  tex.needsUpdate = true;
}

/** Knurled ridges around the knob's edge. */
function KnobRidges({ material }: { material: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const d = new THREE.Object3D();
    const N = 64;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      d.position.set(Math.cos(a) * 0.285, Math.sin(a) * 0.285, 0);
      d.rotation.set(0, 0, a);
      d.scale.set(0.022, 0.016, 0.2);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 64]} material={material}>
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}

/** 24-LED level ring around the knob. */
function KnobDots({
  volRef,
  audio,
  accent,
}: {
  volRef: NumRef;
  audio: AudioRef;
  accent: THREE.Color;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const lastLitRef = useRef(-1);
  const lastPulseRef = useRef(-1);
  const onCol = useMemo(() => new THREE.Color('#d9ccff'), []);
  const offCol = useMemo(() => new THREE.Color('#2a2545'), []);
  const pulseCol = useMemo(() => new THREE.Color(), []);
  const tmpCol = useMemo(() => new THREE.Color(), []);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const d = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const th = (i / 23 - 0.5) * 1.5 * Math.PI;
      d.position.set(Math.sin(th) * 0.46, Math.cos(th) * 0.46, 0);
      d.scale.setScalar(0.026);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
      m.setColorAt(i, offCol);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [offCol]);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const a = audio.current;
    const lit = Math.round(volRef.current * 23);
    const pulse =
      a.reactive > 0
        ? Math.min(1.2, (a.beat * 0.35 + a.bass * 0.25 + a.downbeat * 0.55) * a.reactive)
        : 0;
    if (lit === lastLitRef.current && Math.abs(pulse - lastPulseRef.current) < 0.02) return;
    lastLitRef.current = lit;
    lastPulseRef.current = pulse;
    pulseCol.copy(onCol).lerp(accent, Math.min(0.65, pulse * 0.55)).multiplyScalar(1 + pulse * 0.55);
    for (let i = 0; i < 24; i++) {
      if (i <= lit) {
        tmpCol.copy(pulse > 0.01 ? pulseCol : onCol);
      } else {
        tmpCol.copy(offCol);
      }
      m.setColorAt(i, tmpCol);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 24]} frustumCulled={false}>
      <sphereGeometry args={[1, 10, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/** Layered glass frames behind the player — parallax depth. */
function LayerFrames({ audio }: { audio: AudioRef }) {
  const frames = useMemo(
    () =>
      [
        { s: 1.09, z: -0.55, c: CYAN },
        { s: 1.2, z: -1.15, c: MAGENTA },
        { s: 1.34, z: -1.8, c: VIOLET },
      ].map((f) => {
        const l = outline(W * f.s, H * f.s, R * f.s, f.c, 0.25);
        l.position.z = f.z;
        return l;
      }),
    []
  );
  useFrame(() => {
    const a = audio.current;
    frames.forEach((l, i) => {
      (l.material as THREE.LineBasicMaterial).opacity = 0.14 + a.bass * 0.22 - i * 0.03;
    });
  });
  return (
    <group>
      {frames.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
    </group>
  );
}

interface PlayerProps {
  audio: AudioRef;
  intro: NumRef;
  accent: THREE.Color;
  isPlaying: boolean;
  lowPerformance: boolean;
  performanceMode: PerformanceMode;
  track?: TrackInfo;
  volume?: number;
  useLiveClock?: boolean;
  onTogglePlay?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeek?: (f: number) => void;
  onVolumeChange?: (v: number) => void;
}

function GlassPlayer({
  audio,
  intro,
  accent,
  isPlaying,
  lowPerformance,
  performanceMode,
  track,
  volume,
  useLiveClock,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
}: PlayerProps) {
  const root = useRef<THREE.Group>(null);
  const albumRef = useRef<THREE.Group>(null);
  const knobRef = useRef<THREE.Group>(null);
  const knobRimLightRef = useRef<THREE.PointLight>(null);
  const knobRimRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const underRef = useRef<THREE.Mesh>(null);
  const edgeTop = useRef<THREE.Mesh>(null);
  const edgeBot = useRef<THREE.Mesh>(null);
  const uiMat = useRef<THREE.MeshBasicMaterial>(null);
  const cardRim = useRef<THREE.LineLoop>(null);
  const barsRef = useRef<THREE.InstancedMesh>(null);

  const { camera, size } = useThree();
  const initialVol = typeof volume === 'number' ? THREE.MathUtils.clamp(volume, 0, 1) : 0.75;
  const local = useRef({ pos: 134, vol: initialVol });
  const volNow = useRef(initialVol);
  const lastLocalVolAt = useRef(0);
  const lastNonZeroVol = useRef(initialVol > 0.01 ? initialVol : 0.75);
  const lastSeekAt = useRef(0);
  const dragging = useRef<null | 'seek' | 'vol' | 'knob'>(null);
  const dragInfo = useRef<{ startX: number; startY: number; startVal: number; widthPx: number; latestFrac: number } | null>(null);
  const lastDraw = useRef<{ sig: string; hover: UIState['hover']; t: number }>({
    sig: '',
    hover: null,
    t: 0,
  });
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const glow = useMemo(() => getGlowTexture(), []);
  const sheen = useMemo(() => getSheenTexture(), []);

  const live = useRef({ track, volume, isPlaying, useLiveClock, onSeek, onVolumeChange });
  live.current = { track, volume, isPlaying, useLiveClock, onSeek, onVolumeChange };

  /* geometry */
  const slab = useMemo(() => slabGeo(W, H, R, DEPTH, BEV), []);
  const rim = useMemo(() => outline(W + BEV * 2, H + BEV * 2, R + BEV, '#d8d6ff', 0.58), []);
  const innerRim = useMemo(() => outline(W - 0.14, H - 0.14, R - 0.06, '#a89dff', 0.22), []);
  const hoveredControl = useRef<UIState['hover']>(null);
  const sheenGeo = useMemo(() => uvShapeGeo(W, H, R), []);
  const cardW = 2.1;
  const cardH = 3.2;
  const cardSlab = useMemo(() => slabGeo(cardW, cardH, 0.16, 0.07, 0.03), []);
  const artGeo = useMemo(() => uvShapeGeo(cardW - 0.02, cardH - 0.02, 0.14), []);
  const cardRimLine = useMemo(() => outline(cardW + 0.06, cardH + 0.06, 0.19, '#ffffff', 0.45), []);

  /* moving specular sweep */
  const sweep = useMemo(() => ({ uTime: { value: 0 }, uBeat: { value: 0 } }), []);

  /* UI texture scaled by performanceMode for crisp text without excess GPU cost */
  const texAnisotropy = performanceMode === 'low' ? 4 : performanceMode === 'balanced' ? 8 : 16;
  const ui = useMemo(() => {
    const scale = performanceMode === 'low' ? 1.0 : performanceMode === 'balanced' ? 1.25 : 1.5;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(CW * scale);
    canvas.height = Math.round(CH * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = texAnisotropy;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return { ctx, tex };
  }, [performanceMode, texAnisotropy]);
  useEffect(() => {
    lastDraw.current.sig = '';
    return () => {
      ui.tex.dispose();
    };
  }, [ui]);

  /* album art */
  const placeholder = useMemo(makeAlbumPlaceholder, []);
  useEffect(() => () => placeholder.dispose(), [placeholder]);
  const artRef = useRef<THREE.MeshBasicMaterial>(null);
  useEffect(() => {
    const url = track?.albumArt;
    if (!url) {
      if (artRef.current) {
        artRef.current.map = placeholder;
        artRef.current.needsUpdate = true;
      }
      return;
    }
    let dead = false;
    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(url, (tex) => {
      if (dead) {
        tex.dispose();
        return;
      }
      loadedTex = tex;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = texAnisotropy;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      coverFit(tex, (cardW - 0.02) / (cardH - 0.02));
      if (artRef.current) {
        artRef.current.map = tex;
        artRef.current.needsUpdate = true;
      }
    });
    return () => {
      dead = true;
      if (loadedTex) {
        loadedTex.dispose();
        loadedTex = null;
      }
    };
  }, [track?.albumArt, placeholder, texAnisotropy]);

  useEffect(
    () => () => {
      document.body.style.cursor = '';
    },
    []
  );

  /* mini spectrum bars */
  const barsMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useLayoutEffect(() => {
    const m = barsRef.current;
    if (!m) return;
    const c = new THREE.Color();
    for (let r = 0; r < 5; r++) {
      for (let i = 0; i < BAR_N; i++) {
        gradientColor(ROW_STOPS[r], i / (BAR_N - 1), c);
        m.setColorAt(r * BAR_N + i, c);
      }
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, []);

  const chrome = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#f0f0ff',
        metalness: 1,
        roughness: 0.12,
        clearcoat: 1,
        envMapIntensity: 1.8,
      }),
    []
  );

  const setVolume = useCallback((v: number) => {
    const c = THREE.MathUtils.clamp(v, 0, 1);
    local.current.vol = c;
    volNow.current = c;
    lastLocalVolAt.current = Date.now();
    if (c > 0.01) lastNonZeroVol.current = c;
    live.current.onVolumeChange?.(c);
  }, []);

  const seekTo = useCallback((f: number) => {
    const dur = live.current.track?.duration ?? 278;
    const c = THREE.MathUtils.clamp(f, 0, 1);
    local.current.pos = c * dur;
    lastSeekAt.current = Date.now();
    live.current.onSeek?.(c);
  }, []);

  const barPixelWidth = useCallback(
    (x0: number, x1: number, y: number) => {
      const g = root.current;
      if (!g) return 180;
      g.updateMatrixWorld();
      const a = new THREE.Vector3(x0, y, FRONT + 0.03).applyMatrix4(g.matrixWorld).project(camera);
      const b = new THREE.Vector3(x1, y, FRONT + 0.03).applyMatrix4(g.matrixWorld).project(camera);
      const px = Math.abs(b.x - a.x) * (size.width * 0.5);
      return Math.max(80, px);
    },
    [camera, size.width]
  );

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const mode = dragging.current;
      const info = dragInfo.current;
      if (!mode || !info) return;
      if (mode === 'knob') {
        const delta = (ev.clientX - info.startX - (ev.clientY - info.startY)) / 180;
        setVolume(info.startVal + delta);
      } else if (mode === 'vol') {
        const next = info.startVal + (ev.clientX - info.startX) / info.widthPx;
        setVolume(next);
      } else if (mode === 'seek') {
        const next = THREE.MathUtils.clamp(info.startVal + (ev.clientX - info.startX) / info.widthPx, 0, 1);
        info.latestFrac = next;
        const dur = live.current.track?.duration ?? 278;
        local.current.pos = next * dur;
        lastSeekAt.current = Date.now();
      }
    };
    const onUp = () => {
      const mode = dragging.current;
      const info = dragInfo.current;
      if (mode === 'seek' && info) {
        seekTo(info.latestFrac);
      }
      if (mode) {
        dragging.current = null;
        dragInfo.current = null;
        document.body.style.cursor = '';
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [seekTo, setVolume]);

  useFrame(({ clock, pointer }, delta) => {
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const a = audio.current;
    const e = ease(intro.current);
    const { track: tr, volume: vv, isPlaying: playing, useLiveClock: liveClock } = live.current;
    const nowMs = Date.now();

    const dur = tr?.duration ?? 278;
    const recentlySeeked = dragging.current === 'seek' || nowMs - lastSeekAt.current < 800;
    if (!recentlySeeked && tr?.position === undefined && !liveClock && playing) {
      local.current.pos = (local.current.pos + dt) % dur;
    }
    const pos = recentlySeeked
      ? local.current.pos
      : (tr?.position ?? (liveClock ? getLiveProgressMs() / 1000 : local.current.pos));

    if (
      typeof vv === 'number' &&
      dragging.current !== 'vol' &&
      dragging.current !== 'knob' &&
      nowMs - lastLocalVolAt.current > 1500
    ) {
      const clampedRemote = THREE.MathUtils.clamp(vv, 0, 1);
      local.current.vol = clampedRemote;
      if (clampedRemote > 0.01) lastNonZeroVol.current = clampedRemote;
    }
    const vol = local.current.vol;
    volNow.current = vol;

    const state: UIState = {
      title: tr?.title ?? 'Drift Sequence No. 7',
      artist: tr?.artist ?? 'Orbital Haze',
      pos,
      dur,
      playing,
      vol,
      hover: hoveredControl.current,
    };
    const sig = `${state.title}|${state.artist}|${Math.floor(pos * 4)}|${dur}|${playing}|${vol.toFixed(3)}|${state.hover ?? ''}`;
    const now = performance.now();
    const hoverChanged = state.hover !== lastDraw.current.hover;
    if (sig !== lastDraw.current.sig && (hoverChanged || now - lastDraw.current.t > 80)) {
      drawUI(ui.ctx, state);
      ui.tex.needsUpdate = true;
      lastDraw.current = { sig, hover: state.hover, t: now };
    }

    sweep.uTime.value = t;
    sweep.uBeat.value = a.beat * 0.35;
    if (uiMat.current) uiMat.current.opacity = Math.min(1, e * 1.4);

    /* Steady glass player: smooth subtle parallax + intro rise only (no bobbing/beat-jolts) */
    if (root.current) {
      root.current.rotation.y += (pointer.x * 0.055 - root.current.rotation.y) * Math.min(1, dt * 6);
      root.current.rotation.x += (-pointer.y * 0.028 - root.current.rotation.x) * Math.min(1, dt * 6);
      root.current.position.y = 0.6 - (1 - e) * 0.85;
      root.current.scale.setScalar(0.92 + 0.08 * e);
    }
    if (albumRef.current) {
      albumRef.current.position.y = 0.05;
      albumRef.current.rotation.y = 0.08;
      albumRef.current.scale.setScalar(1);
    }
    if (cardRim.current) {
      (cardRim.current.material as THREE.LineBasicMaterial).opacity = 0.42;
    }
    if (knobRef.current) {
      knobRef.current.rotation.z = -(vol - 0.5) * 1.5 * Math.PI;
    }
    chrome.envMapIntensity = 1.8 + a.downbeat * 1.15;
    if (knobRimLightRef.current) {
      knobRimLightRef.current.intensity = 0.4 + a.downbeat * 4.2;
    }
    if (knobRimRingMatRef.current) {
      knobRimRingMatRef.current.opacity = 0.1 + a.downbeat * 0.45;
    }
    if (haloRef.current) {
      const s = 12.2 + a.bass * 0.9;
      haloRef.current.scale.set(s, s * 0.6, 1);
      (haloRef.current.material as THREE.MeshBasicMaterial).opacity = (0.1 + a.bass * 0.14) * e;
    }
    if (underRef.current) {
      (underRef.current.material as THREE.MeshBasicMaterial).opacity = (0.28 + a.bass * 0.22) * e;
    }
    if (edgeTop.current) {
      (edgeTop.current.material as THREE.MeshBasicMaterial).opacity = (0.26 + a.bass * 0.28) * e;
    }
    if (edgeBot.current) {
      (edgeBot.current.material as THREE.MeshBasicMaterial).opacity = (0.26 + a.mid * 0.35) * e;
    }

    /* mini spectrums */
    const m = barsRef.current;
    if (m) {
      const pitch = (BAR_X1 - BAR_X0) / (BAR_N - 1);
      for (let r = 0; r < 5; r++) {
        const [b0, b1] = ROW_BANDS[r];
        let sum = 0;
        for (let b = b0; b <= b1; b++) sum += a.bands[b];
        const amp = Math.min((sum / (b1 - b0 + 1)) * 1.8, 1);
        const peak = 0.5 + 0.2 * Math.sin(t * 0.5 + r * 1.7);
        const sigma = 0.16 + 0.04 * Math.sin(t * 0.3 + r);
        for (let i = 0; i < BAR_N; i++) {
          const u = i / (BAR_N - 1);
          const bell = Math.exp(-Math.pow((u - peak) / sigma, 2));
          const ripple = 0.72 + 0.28 * Math.sin(i * 1.7 + t * 6 + r * 2);
          const h = (0.025 + amp * (0.06 + 0.3 * bell) * ripple) * e;
          dummy.position.set(BAR_X0 + i * pitch, ROWS[r], 0);
          dummy.scale.set(0.03, Math.max(0.001, Math.min(h, 0.36)), 0.02);
          dummy.updateMatrix();
          m.setMatrixAt(r * BAR_N + i, dummy.matrix);
        }
      }
      m.instanceMatrix.needsUpdate = true;
    }
  });

  const hit = { transparent: true, opacity: 0, depthWrite: false } as const;
  const seekW = SEEK.x1 - SEEK.x0;

  return (
    <group ref={root} position={[0, 0.6, 0]}>
      {/* aura behind the glass (album-art accent) */}
      <mesh ref={haloRef} position={[0, 0.2, -1.2]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={glow}
          color={accent}
          transparent
          opacity={0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <LayerFrames audio={audio} />

      {/* LED light bleeding from the glass edges */}
      <mesh ref={edgeTop} position={[0, H / 2 + 0.1, -0.16]}>
        <planeGeometry args={[W * 0.95, 0.9]} />
        <meshBasicMaterial
          map={glow}
          color={MAGENTA}
          transparent
          opacity={0.28}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={edgeBot} position={[0, -H / 2 - 0.1, -0.16]}>
        <planeGeometry args={[W * 0.95, 0.9]} />
        <meshBasicMaterial
          map={glow}
          color={CYAN}
          transparent
          opacity={0.28}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* crisp frosted glass slab */}
      <mesh geometry={slab}>
        {lowPerformance ? (
          <meshPhysicalMaterial
            color="#c9c8ff"
            transparent
            opacity={0.22}
            roughness={0.2}
            metalness={0.1}
            clearcoat={1}
            envMapIntensity={1.2}
          />
        ) : (
          <meshPhysicalMaterial
            color="#eef0ff"
            transmission={1}
            thickness={0.55}
            roughness={0.18}
            ior={1.38}
            attenuationColor="#7b68ee"
            attenuationDistance={4.2}
            clearcoat={1}
            clearcoatRoughness={0.08}
            specularIntensity={1}
            envMapIntensity={1.2}
          />
        )}
      </mesh>
      <primitive object={rim} position={[0, 0, FRONT + 0.002]} />
      <primitive object={innerRim} position={[0, 0, FRONT + 0.0025]} />

      {/* Crisp emissive bevel edge bars (catch mirror floor reflection) */}
      <mesh position={[0, H / 2 + BEV + 0.005, 0]}>
        <boxGeometry args={[W - 1.2, 0.018, 0.04]} />
        <meshBasicMaterial color={accent} transparent opacity={0.85} toneMapped={false} />
      </mesh>
      <mesh position={[0, -(H / 2 + BEV + 0.005), 0]}>
        <boxGeometry args={[W - 1.2, 0.018, 0.04]} />
        <meshBasicMaterial color={CYAN} transparent opacity={0.85} toneMapped={false} />
      </mesh>

      {/* Physical 3D chrome bevel ring around the play/pause control */}
      <mesh position={[0.08, -1.0, FRONT + 0.012]} material={chrome}>
        <torusGeometry args={[0.37, 0.014, 16, 64]} />
      </mesh>

      {/* gliding specular sweep */}
      <mesh geometry={sheenGeo} position={[0, 0, FRONT + 0.004]}>
        <shaderMaterial
          uniforms={sweep}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={/* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`}
          fragmentShader={/* glsl */ `
            uniform float uTime; uniform float uBeat;
            varying vec2 vUv;
            void main() {
              float d = vUv.x + vUv.y * 0.35;
              float pos = fract(uTime * 0.06 + 0.15) * 2.4 - 0.7;
              float band  = exp(-pow((d - pos) * 5.5, 2.0));
              float band2 = exp(-pow((d - pos + 0.18) * 14.0, 2.0)) * 0.6;
              float a = (band * 0.1 + band2 * 0.08) * (1.0 + uBeat * 0.45);
              gl_FragColor = vec4(vec3(1.0) * a, a);
              #include <colorspace_fragment>
            }`}
        />
      </mesh>
      <mesh geometry={sheenGeo} position={[0, 0, FRONT + 0.003]}>
        <meshBasicMaterial
          map={sheen}
          transparent
          opacity={0.11}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* UI layer */}
      <mesh position={[0, 0, FRONT + 0.006]}>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial
          ref={uiMat}
          map={ui.tex}
          transparent
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>

      {/* five-band spectrums */}
      <group position={[0, 0, FRONT + 0.012]}>
        <instancedMesh
          ref={barsRef}
          args={[undefined, undefined, BAR_N * 5]}
          material={barsMat}
          frustumCulled={false}
        >
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      </group>

      {/* album card protruding from the glass */}
      <group position={[-2.68, 0.05, FRONT + 0.28]}>
        <mesh ref={underRef} position={[0, -0.05, -0.2]}>
          <planeGeometry args={[4.2, 5.4]} />
          <meshBasicMaterial
            map={glow}
            color={accent}
            transparent
            opacity={0.28}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <group ref={albumRef}>
          <mesh geometry={cardSlab}>
            <meshPhysicalMaterial
              color="#10122a"
              metalness={0.6}
              roughness={0.15}
              clearcoat={1}
              envMapIntensity={1.6}
            />
          </mesh>
          <mesh geometry={artGeo} position={[0, 0, 0.068]}>
            <meshBasicMaterial ref={artRef} map={placeholder} toneMapped={false} />
          </mesh>
          <mesh geometry={artGeo} position={[0, 0, 0.07]}>
            <meshBasicMaterial
              map={sheen}
              transparent
              opacity={0.16}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <primitive ref={cardRim} object={cardRimLine} position={[0, 0, 0.072]} />
        </group>
      </group>

      {/* chrome volume knob: knurled edge + LED level ring */}
      <group position={[KNOB_X, VOL.y, FRONT + 0.1]}>
        <group ref={knobRef}>
          <mesh material={chrome} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.27, 0.29, 0.2, 64]} />
          </mesh>
          <KnobRidges material={chrome} />
          <mesh position={[0, 0, 0.101]}>
            <circleGeometry args={[0.21, 48]} />
            <meshPhysicalMaterial
              color="#1b1b2e"
              metalness={0.9}
              roughness={0.3}
              envMapIntensity={1.2}
            />
          </mesh>
          <mesh position={[0, 0.15, 0.108]}>
            <boxGeometry args={[0.03, 0.1, 0.01]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
        </group>
        <group position={[0, 0, 0.06]}>
          <KnobDots volRef={volNow} audio={audio} accent={accent} />
        </group>
        <mesh position={[0, 0, 0.1]}>
          <ringGeometry args={[0.295, 0.312, 48]} />
          <meshBasicMaterial
            ref={knobRimRingMatRef}
            color={accent}
            transparent
            opacity={0.1}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <pointLight
          ref={knobRimLightRef}
          position={[0.35, 0.32, 0.32]}
          color={accent}
          intensity={0.4}
          distance={2.6}
        />
        <mesh
          position={[0, 0, 0.12]}
          {...hoverProps}
          onPointerDown={(e) => {
            e.stopPropagation();
            capture(e);
            dragging.current = 'knob';
            dragInfo.current = {
              startX: e.nativeEvent.clientX,
              startY: e.nativeEvent.clientY,
              startVal: local.current.vol,
              widthPx: 180,
              latestFrac: 0,
            };
          }}
          onPointerUp={(e) => {
            dragging.current = null;
            dragInfo.current = null;
            release(e);
          }}
          onWheel={(e) => {
            e.stopPropagation();
            setVolume(local.current.vol + (e.nativeEvent.deltaY < 0 ? 0.05 : -0.05));
          }}
        >
          <circleGeometry args={[0.42, 32]} />
          <meshBasicMaterial {...hit} />
        </mesh>
      </group>

      {/* interaction zones */}
      <group position={[0, 0, FRONT + 0.03]}>
        <mesh
          position={[(SEEK.x0 + SEEK.x1) / 2, SEEK.y, 0]}
          onPointerOver={() => {
            hoveredControl.current = 'seek';
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            if (dragging.current !== 'seek') {
              hoveredControl.current = null;
              document.body.style.cursor = '';
            }
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            capture(e);
            const initialFrac = e.uv ? THREE.MathUtils.clamp(e.uv.x, 0, 1) : 0;
            const dur = live.current.track?.duration ?? 278;
            local.current.pos = initialFrac * dur;
            lastSeekAt.current = Date.now();
            dragging.current = 'seek';
            dragInfo.current = {
              startX: e.nativeEvent.clientX,
              startY: e.nativeEvent.clientY,
              startVal: initialFrac,
              widthPx: barPixelWidth(SEEK.x0, SEEK.x1, SEEK.y),
              latestFrac: initialFrac,
            };
          }}
          onPointerUp={(e) => {
            if (dragging.current === 'seek' && dragInfo.current) {
              seekTo(dragInfo.current.latestFrac);
            }
            dragging.current = null;
            dragInfo.current = null;
            release(e);
          }}
        >
          <planeGeometry args={[seekW, 0.52]} />
          <meshBasicMaterial {...hit} />
        </mesh>

        {/* Speaker Mute / Unmute hit plane */}
        <mesh
          position={[1.9, VOL.y, 0]}
          onPointerOver={() => {
            hoveredControl.current = 'mute';
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            hoveredControl.current = null;
            document.body.style.cursor = '';
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (local.current.vol > 0.005) {
              lastNonZeroVol.current = local.current.vol;
              setVolume(0);
            } else {
              setVolume(lastNonZeroVol.current > 0.01 ? lastNonZeroVol.current : 0.7);
            }
          }}
        >
          <planeGeometry args={[0.42, 0.48]} />
          <meshBasicMaterial {...hit} />
        </mesh>

        <mesh
          position={[(VOL.x0 + VOL.x1) / 2, VOL.y, 0]}
          onPointerOver={() => {
            hoveredControl.current = 'vol';
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            if (dragging.current !== 'vol') {
              hoveredControl.current = null;
              document.body.style.cursor = '';
            }
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            capture(e);
            const initialVol = e.uv ? THREE.MathUtils.clamp(e.uv.x, 0, 1) : local.current.vol;
            dragging.current = 'vol';
            dragInfo.current = {
              startX: e.nativeEvent.clientX,
              startY: e.nativeEvent.clientY,
              startVal: initialVol,
              widthPx: barPixelWidth(VOL.x0, VOL.x1, VOL.y),
              latestFrac: initialVol,
            };
            setVolume(initialVol);
          }}
          onPointerUp={(e) => {
            dragging.current = null;
            dragInfo.current = null;
            release(e);
          }}
          onWheel={(e) => {
            e.stopPropagation();
            setVolume(local.current.vol + (e.nativeEvent.deltaY < 0 ? 0.05 : -0.05));
          }}
        >
          <planeGeometry args={[VOL.x1 - VOL.x0, 0.56]} />
          <meshBasicMaterial {...hit} />
        </mesh>

        {(
          [
            [-0.96, onPrev, 0.6, 'prev'],
            [0.08, onTogglePlay, 0.85, 'play'],
            [1.05, onNext, 0.6, 'next'],
          ] as [number, (() => void) | undefined, number, UIState['hover']][]
        ).map(([x, fn, size, id]) => (
          <mesh
            key={x}
            position={[x, -1.0, 0]}
            onPointerOver={() => {
              hoveredControl.current = id;
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              hoveredControl.current = null;
              document.body.style.cursor = '';
            }}
            onClick={(e) => {
              e.stopPropagation();
              fn?.();
            }}
          >
            <planeGeometry args={[size, size]} />
            <meshBasicMaterial {...hit} />
          </mesh>
        ))}
      </group>

      <pointLight position={[5.5, 1.5, 1.8]} color={AMBER} intensity={6} distance={9} />
      <pointLight position={[-5.5, -1, 2]} color={accent} intensity={5.5} distance={10} />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Camera                                                                     */
/* -------------------------------------------------------------------------- */

function CameraRig({ intro }: { intro: NumRef }) {
  const { camera } = useThree();

  useLayoutEffect(() => {
    const c = camera as THREE.PerspectiveCamera;
    if (c.isPerspectiveCamera) {
      c.fov = 40;
      c.near = 0.1;
      c.far = 200;
      c.updateProjectionMatrix();
    }
  }, [camera]);

  // Smooth dolly-in intro + subtle pointer parallax, no beat-punch or wide sway.
  useFrame(({ pointer }, delta) => {
    const dt = Math.min(delta, 0.05);
    const e = ease(intro.current);
    const tx = pointer.x * 0.25;
    const ty = 1.45 + pointer.y * 0.12 + (1 - e) * 0.7;
    camera.position.x += (tx - camera.position.x) * Math.min(1, dt * 5);
    camera.position.y += (ty - camera.position.y) * Math.min(1, dt * 5);
    camera.position.z = 11.4 + (1 - e) * 3.8;
    camera.lookAt(0, 1.0, 0);
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/*  Scene                                                                      */
/* -------------------------------------------------------------------------- */

export default function UniverseScene({
  palette,
  intensity,
  isPlaying,
  reducedMotion,
  lowPerformance,
  beatSync = true,
  bands,
  track: trackProp,
  volume: volumeProp,
  onTogglePlay: onTogglePlayProp,
  onPrev: onPrevProp,
  onNext: onNextProp,
  onSeek: onSeekProp,
  onVolumeChange: onVolumeChangeProp,
}: SceneProps) {
  const storeTrack = useCleflyricStore((s) => s.playback.track);
  const storeVolume = useCleflyricStore((s) => s.playback.device?.volumePercent);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const trackId = storeTrack?.id;
  const api = getElectronAPI();

  const accent = useMemo(() => accentFrom(palette), [palette]);
  const intro = useRef(reducedMotion ? 1 : 0);

  const resolvedTrack = useMemo<TrackInfo | undefined>(() => {
    if (trackProp) return trackProp;
    if (!storeTrack) return undefined;
    return {
      title: storeTrack.title,
      artist: storeTrack.artist,
      albumArt: storeTrack.albumArtUrl || undefined,
      duration: Math.max(1, storeTrack.durationMs / 1000),
    };
  }, [trackProp, storeTrack]);

  const resolvedVolume =
    volumeProp ?? (typeof storeVolume === 'number' ? storeVolume / 100 : undefined);

  const volTimerRef = useRef<number | null>(null);
  const pendingVolRef = useRef<number | null>(null);
  const lastVolSentAtRef = useRef(0);

  useEffect(() => {
    return () => {
      if (volTimerRef.current) {
        window.clearTimeout(volTimerRef.current);
        volTimerRef.current = null;
      }
    };
  }, []);

  const notifyRefresh = useCallback((delayMs = 350) => {
    window.dispatchEvent(new CustomEvent('cleflyric:refresh-playback', { detail: { delayMs } }));
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (onTogglePlayProp) {
      onTogglePlayProp();
      return;
    }
    if (!api) return;
    const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
    const currentPlayback = useCleflyricStore.getState().playback;
    const nextPlay = !currentPlayback.isPlaying;
    useCleflyricStore.getState().setPlayback({
      ...currentPlayback,
      isPlaying: nextPlay,
    });
    syncPlaybackClock({
      progressMs: getLiveProgressMs(),
      durationMs: storeTrack?.durationMs ?? 1,
      isPlaying: nextPlay,
      trackId: storeTrack?.id ?? null,
      forceSnap: true,
    });
    void providerApi.controlPlayback(nextPlay ? 'play' : 'pause').then((res) => {
      if (!res.ok && res.error) toast.error('Playback error', { description: res.error });
      notifyRefresh(400);
    });
  }, [onTogglePlayProp, api, activeProvider, storeTrack, notifyRefresh]);

  const handlePrev = useCallback(() => {
    if (onPrevProp) {
      onPrevProp();
      return;
    }
    if (!api) return;
    const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
    void providerApi.controlPlayback('previous').then((res) => {
      if (!res.ok && res.error) toast.error('Playback error', { description: res.error });
      notifyRefresh(450);
    });
  }, [onPrevProp, api, activeProvider, notifyRefresh]);

  const handleNext = useCallback(() => {
    if (onNextProp) {
      onNextProp();
      return;
    }
    if (!api) return;
    const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
    void providerApi.controlPlayback('next').then((res) => {
      if (!res.ok && res.error) toast.error('Playback error', { description: res.error });
      notifyRefresh(450);
    });
  }, [onNextProp, api, activeProvider, notifyRefresh]);

  const handleSeek = useCallback(
    (fraction: number) => {
      if (onSeekProp) {
        onSeekProp(fraction);
        return;
      }
      if (!api || !storeTrack) return;
      const targetMs = Math.round(Math.max(0, Math.min(1, fraction)) * storeTrack.durationMs);
      syncPlaybackClock({
        progressMs: targetMs,
        durationMs: storeTrack.durationMs,
        isPlaying: getPlaybackClockSnapshot().isPlaying,
        trackId: storeTrack.id,
        forceSnap: true,
      });
      const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
      void providerApi.controlPlayback('seek', targetMs).then((res) => {
        if (!res.ok && res.error) toast.error('Seek error', { description: res.error });
        notifyRefresh(500);
      });
    },
    [onSeekProp, api, activeProvider, storeTrack, notifyRefresh]
  );

  const handleVolumeChange = useCallback(
    (v: number) => {
      if (onVolumeChangeProp) {
        onVolumeChangeProp(v);
        return;
      }
      if (!api) return;
      const pct = Math.round(THREE.MathUtils.clamp(v, 0, 1) * 100);
      const current = useCleflyricStore.getState().playback;
      if (current.device) {
        useCleflyricStore.setState({
          playback: {
            ...current,
            device: { ...current.device, volumePercent: pct },
          },
        });
      }

      const sendVolume = (value: number) => {
        lastVolSentAtRef.current = Date.now();
        const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
        void providerApi.controlPlayback('volume', value).then((res) => {
          if (!res.ok && res.error) {
            toast.error('Volume error', { description: res.error });
          }
        });
      };

      pendingVolRef.current = pct;
      const elapsed = Date.now() - lastVolSentAtRef.current;
      if (elapsed >= 130 && !volTimerRef.current) {
        pendingVolRef.current = null;
        sendVolume(pct);
      } else {
        if (volTimerRef.current) window.clearTimeout(volTimerRef.current);
        volTimerRef.current = window.setTimeout(() => {
          volTimerRef.current = null;
          const latest = pendingVolRef.current;
          pendingVolRef.current = null;
          if (latest !== null) sendVolume(latest);
        }, Math.max(40, 130 - elapsed));
      }
    },
    [onVolumeChangeProp, api, activeProvider]
  );

  const downbeatPeakRef = useRef(0);
  const audio = useRef<Audio>({
    bands: new Float32Array(BANDS),
    bass: 0,
    mid: 0,
    high: 0,
    beat: 0,
    downbeat: 0,
    reactive: 0,
    sinceBeat: 9,
    prevBass: 0,
    lastDownbeatIndex: -1,
  });

  useEffect(() => {
    audio.current.lastDownbeatIndex = -1;
  }, [trackId, isPlaying, beatSync]);

  const move = reducedMotion ? 0.15 : isPlaying ? 1 : 0.3;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const a = audio.current;

    if (reducedMotion) intro.current = 1;
    else if (intro.current < 1) intro.current = Math.min(1, intro.current + dt / 2.2);

    const animScale = THREE.MathUtils.clamp(animationIntensity, 0.25, 1.5);
    const sampled = beatSync ? audioEngine.sample(dt, intensity, trackId, isPlaying) : null;
    const beatActive = isPlaying && beatSync && !reducedMotion && sampled !== null;
    a.reactive = beatActive ? animScale : 0;

    if (beatSync && sampled) {
      const srcBands = bands && bands.length > 0 ? bands : sampled.bands;
      const scale = isPlaying
        ? Math.min(1.5, Math.max(intensity, 0.25) * (0.55 + 0.45 * animScale))
        : 0.12;

      let bassSum = 0;
      let midSum = 0;
      let highSum = 0;
      for (let i = 0; i < BANDS; i++) {
        const f = i / (BANDS - 1);
        const raw = srcBands[Math.min(srcBands.length - 1, Math.floor(f * (srcBands.length - 1)))] ?? 0;
        const norm = raw > 1 ? raw / 255 : raw;
        const v = Math.min(1, norm * scale);
        const rate = v > a.bands[i] ? 18 : 6;
        a.bands[i] += (v - a.bands[i]) * (1 - Math.exp(-dt * rate));
        if (i < 9) bassSum += a.bands[i];
        else if (i < 31) midSum += a.bands[i];
        else highSum += a.bands[i];
      }
      a.bass = bassSum / 9;
      a.mid = midSum / 22;
      a.high = highSum / 33;
    } else {
      const rest = isPlaying ? 0.12 : 0.04;
      const restDamp = 1 - Math.exp(-dt * 4.5);
      for (let i = 0; i < BANDS; i++) {
        a.bands[i] += (rest - a.bands[i]) * restDamp;
      }
      a.bass *= Math.exp(-dt * 5);
      a.mid *= Math.exp(-dt * 5);
      a.high *= Math.exp(-dt * 5);
    }

    if (beatActive && sampled && sampled.isBarDownbeat && sampled.beatIndex !== a.lastDownbeatIndex) {
      a.lastDownbeatIndex = sampled.beatIndex;
      downbeatPeakRef.current = 1;
    } else {
      downbeatPeakRef.current *= Math.exp(-dt * 3.2);
      if (downbeatPeakRef.current < 0.001) downbeatPeakRef.current = 0;
    }
    const targetDownbeat = beatActive ? downbeatPeakRef.current * Math.min(1.35, animScale) : 0;
    a.downbeat += (targetDownbeat - a.downbeat) * (1 - Math.exp(-dt * 12));

    const hit =
      beatActive &&
      sampled !== null &&
      (sampled.beatPulse > 0.72 || a.bass - a.prevBass > 0.08) &&
      a.sinceBeat > 0.28;
    if (hit) {
      a.beat = Math.min(1.25, animScale);
      a.sinceBeat = 0;
    }
    a.beat = Math.max(a.beat - dt * 4, 0);
    a.sinceBeat += dt;
    a.prevBass = a.bass;
  });

  const isLow = performanceMode === 'low';
  const bokehCount = isLow ? 45 : performanceMode === 'balanced' ? 90 : 160;
  const dustCount = isLow ? 36 : performanceMode === 'balanced' ? 80 : 140;
  const nearWallCount = isLow ? 56 : performanceMode === 'balanced' ? 84 : 118;
  const farWallCount = isLow ? 24 : performanceMode === 'balanced' ? 38 : 56;

  return (
    <>
      <fog attach="fog" args={['#07030f', 18, 48]} />
      <ambientLight intensity={0.12} />
      <spotLight position={[0, 9, 5]} angle={0.55} penumbra={1} intensity={35} color="#E8DFFF" />

      <StudioEnvironment />
      {CAMERA_RIG && <CameraRig intro={intro} />}
      <Sky audio={audio} />
      <MirrorFloor performanceMode={performanceMode} audio={audio} accent={accent} />
      {!isLow && <FloorGrid />}
      <FloorLight audio={audio} accent={accent} />

      <Bokeh count={bokehCount} intro={intro} />
      <Dust count={dustCount} move={move} audio={audio} />
      {!isLow && <LightShafts audio={audio} move={move} />}
      <Streaks audio={audio} />

      {/* waveform wall — near layer (with peak-hold caps) + dim far layer */}
      <WaveWall
        audio={audio}
        intro={intro}
        count={nearWallCount}
        width={19}
        z={-2.4}
        maxH={4.3}
        dim={1}
        caps
      />
      <WaveWall
        audio={audio}
        intro={intro}
        count={farWallCount}
        width={32}
        z={-7}
        maxH={6}
        dim={0.35}
      />

      <GlassBadge move={move} intro={intro} />

      <GlassPlayer
        audio={audio}
        intro={intro}
        accent={accent}
        isPlaying={isPlaying}
        lowPerformance={lowPerformance}
        performanceMode={performanceMode}
        track={resolvedTrack}
        volume={resolvedVolume}
        useLiveClock={Boolean(storeTrack)}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
      />
    </>
  );
}
