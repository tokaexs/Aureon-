import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 vUv;

uniform vec2 uRes;
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeat;
uniform float uIntensity;
uniform float uEnergy[16];

// Lightning & hex grid surge
uniform float uFlash;
uniform float uBolt;
uniform float uBoltX;
uniform float uBoltSeed;
uniform float uGridSurge;

float hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 6; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(2.31, 7.19);
    a *= 0.5;
  }
  return v;
}

float fbmFast(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.05 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float hexDist(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

vec4 hexCoords(vec2 uv) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  return vec4(atan(gv.x, gv.y), 0.5 - hexDist(gv), uv - gv);
}

float sampleBand(float x) {
  float idx = clamp(x, 0.0, 1.0) * 15.0;
  int i0 = int(floor(idx));
  float t = fract(idx);
  float v0 = 0.0;
  float v1 = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i == i0) v0 = uEnergy[i];
    if (i == i0 + 1) v1 = uEnergy[i];
  }
  if (i0 >= 15) v1 = v0;
  return mix(v0, v1, t);
}

// Jagged main channel + two forks. Returns (core, glow).
float boltPath(float y, float seed) {
  float t = clamp((0.52 - y) / 0.74, 0.0, 1.0);
  float j = (noise(vec2(y * 8.0, seed)) - 0.5) * 0.16
          + (noise(vec2(y * 21.0, seed + 7.0)) - 0.5) * 0.06
          + (noise(vec2(y * 53.0, seed + 3.0)) - 0.5) * 0.02;
  return j * (0.4 + t) + sin(y * 3.0 + seed) * 0.05 * t;
}

vec2 bolt(vec2 p, float x0, float seed) {
  float y = p.y;
  float vis = smoothstep(-0.235, -0.21, y);

  float cx = x0 + boltPath(y, seed);
  float d0 = abs(p.x - cx);
  float core = exp(-d0 * d0 * 380000.0);
  float glow = exp(-d0 * 38.0) * 0.5 + exp(-d0 * 9.0) * 0.16;

  // Fork A
  float dirA = fract(seed * 3.1) > 0.5 ? 1.0 : -1.0;
  float yA = 0.16 + fract(seed * 1.7) * 0.14;
  float xA = x0 + boltPath(yA, seed);
  float bxA = xA + (yA - y) * 0.5 * dirA + (noise(vec2(y * 30.0, seed + 11.0)) - 0.5) * 0.05;
  float mA = step(y, yA) * (1.0 - step(y, -0.1)) * exp(-(yA - y) * 3.2);
  float dA = abs(p.x - bxA);
  core = max(core, exp(-dA * dA * 520000.0) * mA * 0.75);
  glow += exp(-dA * 42.0) * mA * 0.32;

  // Fork B
  float dirB = -dirA;
  float yB = -0.02 + fract(seed * 5.3) * 0.1;
  float xB = x0 + boltPath(yB, seed);
  float bxB = xB + (yB - y) * 0.42 * dirB + (noise(vec2(y * 34.0, seed + 21.0)) - 0.5) * 0.04;
  float mB = step(y, yB) * (1.0 - step(y, -0.15)) * exp(-(yB - y) * 3.6);
  float dB = abs(p.x - bxB);
  core = max(core, exp(-dB * dB * 650000.0) * mB * 0.6);
  glow += exp(-dB * 46.0) * mB * 0.24;

  return vec2(core, glow) * vis;
}

float godRay(vec2 p, vec2 origin, float angle, float width, float soft, float noiseVal) {
  vec2 d = p - origin;
  float c = cos(angle);
  float s = sin(angle);
  vec2 r = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  float along = max(0.0, -r.y);
  float spread = width + along * 0.34;
  float edge = smoothstep(spread, spread * (1.0 - soft), abs(r.x));
  float falloff = exp(-along * 1.18) * smoothstep(0.0, 0.14, along);
  return edge * falloff * (0.62 + 0.58 * noiseVal);
}

float emberLayer(vec2 p, float scale, float speed, float threshold, float t) {
  vec2 ep = p * scale + vec2(sin(t * 0.23 + scale) * 0.35, -t * speed);
  vec2 cell = floor(ep);
  vec2 local = fract(ep) - 0.5;
  float h = hash(cell);
  if (h < threshold) return 0.0;
  vec2 drift = vec2(sin(h * 53.0 + t * (0.7 + h * 0.5)), cos(h * 37.0 + t * 0.6)) * 0.3;
  float d = length(local - drift);
  float twinkle = 0.45 + 0.55 * sin(t * (2.2 + h * 3.0) + h * 31.0);
  float size = 0.03 + fract(h * 19.3) * 0.065;
  return (smoothstep(size, 0.0, d) + 0.35 * exp(-d * 18.0)) * twinkle;
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
  float dist = length(p);
  float horizonY = -0.22;

  float t = uTime;
  float tA = t * 0.27;
  float tB = t * 0.163;
  float tC = t * 0.109;
  float tD = t * 0.43;

  vec3 obsidian   = vec3(0.006, 0.014, 0.011);
  vec3 gunmetal   = vec3(0.048, 0.078, 0.072);
  vec3 deepPine   = vec3(0.015, 0.21, 0.145);
  vec3 emerald    = vec3(0.065, 0.74, 0.49);
  vec3 jade       = vec3(0.24, 0.90, 0.66);
  vec3 arcaneGold = vec3(0.56, 0.80, 0.16);
  vec3 coldSilver = vec3(0.68, 0.76, 0.73);
  vec3 flashCol   = vec3(0.55, 1.0, 0.72);

  vec3 col = obsidian;

  // 1. Billowing throne-room smoke
  vec2 sq = vec2(p.x * 1.9, p.y * 2.3);
  vec2 w1 = vec2(
    fbm(sq + vec2(tA * 0.65, -tB * 0.4)),
    fbm(sq + vec2(-tB * 0.55, tC * 0.7) + vec2(4.2, 1.7))
  );
  vec2 w2 = vec2(
    fbm(sq * 1.25 + 2.0 * w1 + vec2(tC * 0.85, -tA * 0.35)),
    fbm(sq * 1.2 + 1.9 * w1 + vec2(-tA * 0.42, -tB * 0.6))
  );
  float smoke = fbm(sq * 1.05 + 1.75 * w2 + vec2(0.0, -tD * 0.22));
  float wisps = fbmFast(sq * 3.1 - 1.25 * w1 + vec2(sin(tC) * 0.7, -tD * 0.48));

  float smokeMask = smoothstep(-0.34, 0.48, p.y);
  col += mix(gunmetal * 0.4, deepPine * 1.15, smoothstep(0.18, 0.85, smoke)) * smokeMask * (0.65 + uIntensity * 0.35);
  col += emerald * pow(smoothstep(0.36, 0.9, wisps), 1.85) * smokeMask * (0.28 + uBass * 0.24 + uMid * 0.16);

  // 1b. Thunder illuminates smoke from inside
  float near = exp(-pow((p.x - uBoltX) * 1.5, 2.0));
  col += flashCol * uFlash * smokeMask * (0.10 + 0.55 * smoothstep(0.2, 0.9, smoke) + 0.5 * near * (0.3 + smoke));

  // 2. Volumetric god-rays
  float sway = sin(tC * 1.3) * 0.08;
  float rNoise = fbmFast(vec2(p.x * 2.6 + tB * 0.5, p.y * 1.4 - tA * 0.35));
  float ray1 = godRay(p, vec2(0.0, 0.72), 0.0 + sway * 0.35, 0.04, 0.78, rNoise);
  float ray2 = godRay(p, vec2(-0.34, 0.70), 0.34 + sway * 0.5, 0.025, 0.82, rNoise);
  float ray3 = godRay(p, vec2(0.34, 0.70), -0.34 - sway * 0.4, 0.025, 0.82, rNoise);
  float ray4 = godRay(p, vec2(-0.68, 0.68), 0.52 - sway * 0.3, 0.018, 0.85, rNoise);
  float ray5 = godRay(p, vec2(0.68, 0.68), -0.52 + sway * 0.3, 0.018, 0.85, rNoise);
  float rays = (ray1 * 0.95 + (ray2 + ray3) * 0.62 + (ray4 + ray5) * 0.38);
  col += mix(emerald, jade, 0.32) * rays * (0.24 + uBass * 0.22 + uBeat * 0.18 + uFlash * 0.35);

  // 3. Subtle arcane lightning veins inside upper smoke
  float boltBand = abs(sin((p.x + w1.x * 0.38) * 5.2 + t * 0.9));
  float boltCore = exp(-pow((boltBand - 0.985) * 140.0, 2.0));
  float boltMask = smoothstep(0.05, 0.45, p.y) * smoothstep(0.62, 0.22, abs(p.x)) * pow(smoothstep(0.52, 0.86, wisps), 2.0);
  col += mix(jade, arcaneGold, 0.22) * boltCore * boltMask * (0.12 + uBeat * 0.42 + uHigh * 0.28);

  // 3b. Active lightning strike
  if (uBolt > 0.002 && p.y > horizonY - 0.03) {
    vec2 b = bolt(p, uBoltX, uBoltSeed);
    col += vec3(0.88, 1.0, 0.93) * b.x * uBolt * 1.8;
    col += mix(emerald, jade, 0.6) * b.y * uBolt * 1.3;
  }

  // 4. Reflective obsidian hex floor
  if (p.y < horizonY) {
    float depth = max(0.025, horizonY - p.y);
    float perspZ = 0.26 / depth;
    vec2 floorUv = vec2(p.x * perspZ * 1.6, perspZ - t * 0.42);
    vec4 fhc = hexCoords(floorUv * 1.45);
    float fEdge = smoothstep(0.075, 0.014, fhc.y);
    float fFade = exp(-depth * 4.4) * smoothstep(1.35, 0.12, abs(p.x));

    float ripple = sin(perspZ * 6.5 - t * 2.4 + fbmFast(floorUv * 1.2) * 3.0);
    float specBand = smoothstep(0.02, 0.25, depth) * exp(-abs(p.x) * (2.6 - uBass * 0.6));
    float refl = (0.28 + 0.22 * ripple) * exp(-depth * 3.2) * specBand;
    float horizonLine = exp(-depth * 62.0) * smoothstep(1.15, 0.0, abs(p.x));

    vec3 floorBase = obsidian * 0.72 + gunmetal * 0.18 * exp(-depth * 4.0);
    floorBase += mix(emerald, arcaneGold, 0.18) * fEdge * fFade * (0.28 + uBass * 0.24 + uGridSurge * 0.55);
    floorBase += emerald * refl * (0.38 + uBass * 0.35 + uBeat * 0.22 + uGridSurge * 0.28);
    floorBase += mix(emerald, coldSilver, 0.35) * horizonLine * (0.38 + uBeat * 0.22 + uGridSurge * 0.35);

    float bandH = sampleBand(clamp(abs(p.x) * 0.9, 0.0, 1.0));
    floorBase += deepPine * bandH * exp(-depth * 5.2) * 0.45;

    // Thunder reflection on wet floor
    floorBase += emerald * uFlash * (0.10 + fEdge * 0.9) * fFade;
    if (uBolt > 0.002) {
      float wob = sin(perspZ * 14.0 - t * 3.0) * 0.006 + (fbmFast(floorUv * 2.0) - 0.5) * 0.02;
      vec2 br = bolt(vec2(p.x + wob, 2.0 * horizonY - p.y), uBoltX, uBoltSeed);
      floorBase += mix(emerald, jade, 0.5) * (br.y * 0.55 + br.x * 0.18) * uBolt * exp(-depth * 2.6);
    }

    col = mix(col, floorBase, smoothstep(horizonY, horizonY - 0.022, p.y));
  } else {
    float hMist = exp(-pow((p.y - horizonY) * 10.5, 2.0));
    col += mix(deepPine, emerald, 0.35) * hMist * (0.26 + uBass * 0.18);
  }

  // 4b. Ground-fog bank rolling along horizon (lit by lightning)
  float gf = fbmFast(vec2(p.x * 1.7 + tA * 0.9, p.y * 5.5 - tC * 0.2));
  float gfMask = exp(-pow((p.y - horizonY - 0.04) * 4.6, 2.0));
  col += mix(deepPine, emerald, 0.4) * smoothstep(0.35, 0.85, gf) * gfMask * (0.34 + uBass * 0.2 + uFlash * 0.6);

  // 5. Twin horizon spectrum monoliths
  float barX = abs(p.x) / max(aspect * 0.5, 0.5);
  float specAmp = sampleBand(clamp(barX * 1.15, 0.0, 1.0));
  float barH = (0.014 + specAmp * 0.085) * (0.75 + uIntensity * 0.4) * smoothstep(0.92, 0.12, barX);
  float barY = p.y - horizonY;
  float barGrid = smoothstep(0.28, 0.52, abs(fract(p.x * 38.0) - 0.5));
  float barMask = smoothstep(barH, barH - 0.008, barY) * smoothstep(-0.004, 0.004, barY) * barGrid;
  float barRefl = smoothstep(barH * 0.65, barH * 0.65 - 0.008, -barY) * smoothstep(-0.004, 0.004, -barY) * barGrid * 0.4;
  col += mix(emerald, arcaneGold, smoothstep(0.0, 0.09, abs(barY))) * (barMask + barRefl) * (0.42 + uBeat * 0.25 + uGridSurge * 0.32);

  // 6. Central sculpted emerald aura
  float coreGlow = exp(-dist * (2.9 - uBass * 0.5)) * (0.22 + uBass * 0.18 + uBeat * 0.14);
  col += emerald * coreGlow;

  // 7. Dual-depth floating embers
  float embersFar = emberLayer(p, 11.5, 0.34, 0.86, t);
  float embersNear = emberLayer(p + vec2(3.1, 1.7), 6.2, 0.58, 0.91, t);
  col += mix(emerald, arcaneGold, 0.38) * embersFar * (0.5 + uHigh * 0.45);
  col += mix(jade, arcaneGold, 0.52) * embersNear * (0.68 + uHigh * 0.55);

  // 8. Brushed gunmetal cinema vignette
  float vig = 1.0 - smoothstep(0.42, 1.24, length(vec2(p.x * 0.88, p.y * 1.05)));
  col *= mix(0.24, 1.0, vig);

  col = 1.0 - exp(-col * 1.22);
  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) * 0.0045;

  gl_FragColor = vec4(col, 1.0);
}
`;

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  depth: number; // 0 = far, 1 = mid, 2 = near
  alpha: number;
  width: number;
}

interface SplashRipple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
}

const APPARITION_INTERVAL_MS = 10_500;
let persistedApparitionIdx = 0;
let persistedApparitionAt = Date.now();

export function DoomStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const astrolabeRef = useRef<SVGSVGElement | null>(null);
  const ringOuterRef = useRef<SVGGElement | null>(null);
  const ringMidRef = useRef<SVGGElement | null>(null);
  const ringInnerRef = useRef<SVGGElement | null>(null);
  const lyricGlowRef = useRef<HTMLDivElement | null>(null);
  const apparitionWrapRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef(0);

  const track = useCleflyricStore((s) => s.playback.track);
  const trackId = track?.id;
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const palette = useCleflyricStore((s) => s.palette);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);

  const [apparitionIdx, setApparitionIdx] = useState(() => persistedApparitionIdx);
  const { lyrics, activeIndex, seekToLine } = useSyncedLyricIndex();

  useEffect(() => {
    let timerId = 0;
    const scheduleNext = () => {
      const elapsed = Date.now() - persistedApparitionAt;
      const delay = Math.max(120, APPARITION_INTERVAL_MS - (elapsed % APPARITION_INTERVAL_MS));
      timerId = window.setTimeout(() => {
        persistedApparitionIdx = (persistedApparitionIdx + 1) % 4;
        persistedApparitionAt = Date.now();
        setApparitionIdx(persistedApparitionIdx);
        scheduleNext();
      }, delay);
    };
    scheduleNext();
    return () => window.clearTimeout(timerId);
  }, []);

  const liveRef = useRef({
    isPlaying,
    beatSync,
    trackId,
    intensity: animationIntensity,
    reducedMotion,
    performanceMode,
  });
  liveRef.current = {
    isPlaying,
    beatSync,
    trackId,
    intensity: animationIntensity,
    reducedMotion,
    performanceMode,
  };

  // WebGL atmosphere + thunder (no screen bounce / no shader rain)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', {
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uBass = gl.getUniformLocation(prog, 'uBass');
    const uMid = gl.getUniformLocation(prog, 'uMid');
    const uHigh = gl.getUniformLocation(prog, 'uHigh');
    const uBeat = gl.getUniformLocation(prog, 'uBeat');
    const uIntensity = gl.getUniformLocation(prog, 'uIntensity');
    const uEnergy = gl.getUniformLocation(prog, 'uEnergy[0]');
    const uFlash = gl.getUniformLocation(prog, 'uFlash');
    const uBolt = gl.getUniformLocation(prog, 'uBolt');
    const uBoltX = gl.getUniformLocation(prog, 'uBoltX');
    const uBoltSeed = gl.getUniformLocation(prog, 'uBoltSeed');
    const uGridSurge = gl.getUniformLocation(prog, 'uGridSurge');

    const energy = new Float32Array(16);
    let rafId = 0;
    let last = performance.now();
    let elapsed = 31.4 + Math.random() * 140;
    let smoothPulse = 0;
    let smoothBass = 0;
    let smoothBassOut = 0.12;
    let smoothMidOut = 0.1;
    let smoothHighOut = 0.08;
    let flashVal = 0;
    let boltVal = 0;
    let gridSurgeVal = 0;
    let lastDownbeatBeat = -1;
    let lastTrackId = liveRef.current.trackId;
    let lastBeatSync = liveRef.current.beatSync;
    let lastPlaying = liveRef.current.isPlaying;
    let boltSide = 1;
    let ringOuterDeg = 0;
    let ringMidDeg = 0;
    let ringInnerDeg = 0;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    // Thunder bolt state
    const strike = { sinceLast: 6, x: 0.45, seed: 1 };

    const resize = () => {
      const mode = liveRef.current.performanceMode;
      const scale =
        mode === 'low' ? 0.65 : mode === 'balanced' ? 0.9 : Math.min(window.devicePixelRatio || 1, 1.25);
      const w = Math.max(1, Math.floor(canvas.clientWidth * scale));
      const h = Math.max(1, Math.floor(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const { isPlaying: playing, beatSync: syncOn, trackId: curTrackId, intensity, reducedMotion: rm } = liveRef.current;

      if (curTrackId !== lastTrackId || syncOn !== lastBeatSync || playing !== lastPlaying) {
        lastDownbeatBeat = -1;
        lastTrackId = curTrackId;
        lastBeatSync = syncOn;
        lastPlaying = playing;
      }

      const animScale = Math.min(1.5, Math.max(0.25, intensity));
      const beatActive = playing && syncOn && !rm;

      elapsed += dt * (rm ? 0.42 : playing ? 1.0 : 0.56);
      const sample = audioEngine.sample(dt, intensity, curTrackId, playing);

      const bands = sample.bands;
      const energyDamp = 1 - Math.exp(-dt * 10);
      for (let i = 0; i < 16; i++) {
        const idx = Math.min(bands.length - 1, Math.floor((i / 15) * (bands.length - 1)));
        const target = beatActive
          ? Math.min(1, ((bands[idx] ?? 0) / 255) * (0.88 + animScale * 0.36))
          : playing
            ? 0.16
            : 0.1;
        energy[i] += (target - energy[i]) * energyDamp;
      }

      // Deterministic beatHit + isBarDownbeat arcane lightning & hex-grid surge
      strike.sinceLast += dt;
      if (beatActive) {
        if (
          sample.beatHit &&
          sample.isBarDownbeat &&
          sample.beatIndex !== lastDownbeatBeat &&
          strike.sinceLast > 0.45
        ) {
          lastDownbeatBeat = sample.beatIndex;
          const aspect = canvas.width / Math.max(canvas.height, 1);
          boltSide = -boltSide;
          strike.sinceLast = 0;
          strike.x = boltSide * aspect * (0.24 + ((Math.abs(sample.beatIndex) * 0.17) % 0.18));
          strike.seed = (strike.seed + 13.7 + (sample.beatIndex % 7) * 2.3) % 97;
          boltVal = 1.0;
          flashVal = 1.0;
          gridSurgeVal = 1.0;
        } else if (sample.beatHit && sample.bass > 0.48 && strike.sinceLast > 0.9) {
          flashVal = Math.max(flashVal, 0.35);
          gridSurgeVal = Math.max(gridSurgeVal, 0.45);
        }
      }

      boltVal *= Math.exp(-dt * 9.5);
      if (boltVal < 0.002) boltVal = 0;
      flashVal *= Math.exp(-dt * 6.2);
      if (flashVal < 0.002) flashVal = 0;
      gridSurgeVal *= Math.exp(-dt * 4.5);
      if (gridSurgeVal < 0.002) gridSurgeVal = 0;

      const flashScaled = beatActive ? flashVal * Math.min(1.2, 0.65 + animScale * 0.38) : 0;
      const boltScaled = beatActive ? boltVal * Math.min(1.25, 0.72 + animScale * 0.36) : 0;
      const gridScaled = beatActive ? gridSurgeVal * Math.min(1.25, 0.65 + animScale * 0.42) : 0;
      flashRef.current = flashScaled;

      // Smooth bass & pulse for astrolabe scale + rotation speed
      const bassTarget = beatActive ? sample.bass : 0;
      const bassRate = bassTarget > smoothBass ? 14 : 5.2;
      smoothBass += (bassTarget - smoothBass) * (1 - Math.exp(-dt * bassRate));

      const targetPulse = beatActive
        ? Math.max(sample.beatPulse * 0.55 + sample.bass * 0.45, flashVal * 0.72)
        : 0;
      smoothPulse += (targetPulse - smoothPulse) * (1 - Math.exp(-dt * 8));

      const bandDamp = 1 - Math.exp(-dt * 7.5);
      smoothBassOut += ((beatActive ? sample.bass : playing ? 0.14 : 0.1) - smoothBassOut) * bandDamp;
      smoothMidOut += ((beatActive ? sample.mid : playing ? 0.11 : 0.08) - smoothMidOut) * bandDamp;
      smoothHighOut += ((beatActive ? sample.high : playing ? 0.09 : 0.06) - smoothHighOut) * bandDamp;

      // Speed-gated rotating SVG astrolabe + subtle bass-kick scale pulse
      const spinMult = rm
        ? 0
        : !playing
          ? 0.25
          : !syncOn
            ? 0.85 * animScale
            : (0.95 + smoothBass * 0.65 + smoothPulse * 0.5) * animScale;
      ringOuterDeg = (ringOuterDeg + dt * (360 / 96) * spinMult) % 360;
      ringMidDeg = (ringMidDeg - dt * (360 / 64) * spinMult) % 360;
      ringInnerDeg = (ringInnerDeg + dt * (360 / 38) * spinMult) % 360;

      if (ringOuterRef.current) ringOuterRef.current.setAttribute('transform', `rotate(${ringOuterDeg.toFixed(2)} 300 300)`);
      if (ringMidRef.current) ringMidRef.current.setAttribute('transform', `rotate(${ringMidDeg.toFixed(2)} 300 300)`);
      if (ringInnerRef.current) ringInnerRef.current.setAttribute('transform', `rotate(${ringInnerDeg.toFixed(2)} 300 300)`);

      if (astrolabeRef.current) {
        const s = beatActive ? 1 + smoothBass * 0.048 * Math.min(1.4, animScale) : 1;
        astrolabeRef.current.style.transform = `scale3d(${s.toFixed(4)}, ${s.toFixed(4)}, 1)`;
      }
      if (apparitionWrapRef.current) {
        apparitionWrapRef.current.style.opacity = `${(0.9 + smoothPulse * 0.1).toFixed(3)}`;
      }
      if (lyricGlowRef.current) {
        lyricGlowRef.current.style.opacity = `${(0.56 + flashScaled * 0.24).toFixed(3)}`;
      }

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uBass, smoothBassOut);
      gl.uniform1f(uMid, smoothMidOut);
      gl.uniform1f(uHigh, smoothHighOut);
      gl.uniform1f(uBeat, beatActive ? sample.beatPulse : 0);
      gl.uniform1f(uIntensity, intensity);
      gl.uniform1fv(uEnergy, energy);
      gl.uniform1f(uFlash, flashScaled);
      gl.uniform1f(uBolt, boltScaled);
      gl.uniform1f(uBoltX, strike.x);
      gl.uniform1f(uBoltSeed, strike.seed);
      gl.uniform1f(uGridSurge, gridScaled);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      rafId = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (!rafId && !hidden) {
        last = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    };
    const onVisibility = () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    startLoop();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
    };
  }, []);

  // Custom blended 3-plane parallax rain + wet-floor splash ripples
  useEffect(() => {
    const canvas = rainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const drops: RainDrop[] = [];
    const ripples: SplashRipple[] = [];

    const makeDrop = (depth: number, randomY = false): RainDrop => {
      const len = depth === 0 ? 22 + Math.random() * 24 : depth === 1 ? 34 + Math.random() * 34 : 52 + Math.random() * 48;
      const speed = depth === 0 ? 480 + Math.random() * 140 : depth === 1 ? 760 + Math.random() * 220 : 1120 + Math.random() * 280;
      return {
        x: Math.random() * (w + 260) - 130,
        y: randomY ? Math.random() * h : -len - Math.random() * h * 0.35,
        len,
        speed,
        depth,
        alpha: depth === 0 ? 0.08 + Math.random() * 0.06 : depth === 1 ? 0.14 + Math.random() * 0.09 : 0.22 + Math.random() * 0.12,
        width: depth === 0 ? 0.65 : depth === 1 ? 0.95 : 1.3,
      };
    };

    const resize = () => {
      w = canvas.clientWidth || 1280;
      h = canvas.clientHeight || 720;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const mode = liveRef.current.performanceMode;
      const targetCount = mode === 'low' ? 68 : mode === 'balanced' ? 120 : 175;
      drops.length = 0;
      for (let i = 0; i < targetCount; i++) {
        const depth = i % 10 < 5 ? 0 : i % 10 < 8 ? 1 : 2;
        drops.push(makeDrop(depth, true));
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    let rafId = 0;
    let last = performance.now();
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const slope = -0.14; // sleek diagonal wind slant

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const { reducedMotion: rm } = liveRef.current;
      const flash = flashRef.current;
      const speedScale = rm ? 0.32 : 1.0;

      ctx.clearRect(0, 0, w, h);

      // Floor horizon zone where rain meets the reflective obsidian surface
      const floorTop = h * 0.72;
      const glintBoost = 1 + flash * 1.45;
      const tintG = flash > 0.12 ? 255 : 235;
      const tintB = flash > 0.12 ? 228 : 214;

      // Batch raindrops into 3 depth planes (3 stroke calls total instead of 175 gradient allocations/frame)
      ctx.lineCap = 'round';
      for (let layer = 0; layer < 3; layer++) {
        const lw = layer === 0 ? 0.65 : layer === 1 ? 0.95 : 1.3;
        const baseA = layer === 0 ? 0.11 : layer === 1 ? 0.19 : 0.28;
        ctx.lineWidth = lw;
        ctx.strokeStyle = `rgba(185, ${tintG}, ${tintB}, ${Math.min(0.75, baseA * glintBoost)})`;
        ctx.beginPath();

        for (let i = 0; i < drops.length; i++) {
          const d = drops[i];
          if (d.depth !== layer) continue;
          d.y += d.speed * speedScale * dt;
          d.x += d.speed * speedScale * slope * dt;

          const dx = d.len * slope;
          ctx.moveTo(d.x - dx, d.y - d.len);
          ctx.lineTo(d.x, d.y);

          if (d.depth >= 1 && d.y > floorTop && Math.random() < 0.045 && ripples.length < 28) {
            ripples.push({
              x: d.x,
              y: d.y + Math.random() * (h - floorTop) * 0.2,
              r: 2,
              maxR: 12 + Math.random() * 18,
              alpha: 0.24 + flash * 0.24,
            });
          }

          if (d.y - d.len > h + 20 || d.x < -160) {
            drops[i] = makeDrop(d.depth, false);
          }
        }
        ctx.stroke();
      }

      // Draw soft elliptical splash ripples on the wet floor
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 34 * dt;
        rp.alpha -= 0.42 * dt;
        if (rp.alpha <= 0 || rp.r >= rp.maxR) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(110, 240, 190, ${rp.alpha * (1 + flash * 0.8)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.24, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      rafId = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (!rafId && !hidden) {
        last = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    };
    const onVisibility = () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    startLoop();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
    };
  }, []);

  const activeLineObj = lyrics?.lines[activeIndex] ?? null;
  const currentLine = activeLineObj?.text ?? '';
  const currentWords = useMemo(() => (currentLine ? currentLine.split(/\s+/) : []), [currentLine]);
  const accentHex = palette.accent || '#34d399';

  const ticks = useMemo(
    () =>
      Array.from({ length: 72 }, (_, i) => {
        const angle = (i * 5 * Math.PI) / 180;
        const major = i % 6 === 0;
        const r1 = major ? 242 : 247;
        const r2 = 256;
        return {
          x1: 300 + Math.cos(angle) * r1,
          y1: 300 + Math.sin(angle) * r1,
          x2: 300 + Math.cos(angle) * r2,
          y2: 300 + Math.sin(angle) * r2,
          major,
        };
      }),
    []
  );

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#020604] select-none">
      {/* WebGL Emerald Throne Room + Thunder Shader */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full block" />

      {/* Atmospheric Doom apparitions emerging seamlessly with feathered edges */}
      <div
        ref={apparitionWrapRef}
        className="pointer-events-none absolute inset-0 overflow-hidden will-change-[opacity]"
      >
        <AnimatePresence mode="sync">
          {apparitionIdx === 0 && (
            <motion.div
              key="doom-app-profile"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -24, scale: 1.02 }}
              animate={reducedMotion ? { opacity: 0.46 } : { opacity: 0.56, x: 0, scale: 1.05 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -16, scale: 1.07 }}
              transition={{ duration: reducedMotion ? 0.5 : 2.6, ease: [0.22, 1, 0.36, 1] }}
              className="absolute -left-[4vw] bottom-0 h-[86vh] max-h-[820px] w-auto select-none will-change-transform"
              style={{ 
                mixBlendMode: 'lighten',
                filter: 'contrast(1.12) saturate(1.08)',
                WebkitMaskImage:
                  'radial-gradient(ellipse 72% 82% at 44% 52%, rgba(0,0,0,1) 36%, rgba(0,0,0,0.45) 66%, rgba(0,0,0,0) 96%)',
                maskImage:
                  'radial-gradient(ellipse 72% 82% at 44% 52%, rgba(0,0,0,1) 36%, rgba(0,0,0,0.45) 66%, rgba(0,0,0,0) 96%)',
              }}
            >
              <img
                src="./images/doom-profile.png"
                alt=""
                draggable={false}
                className="h-full w-auto object-contain object-left-bottom"
              />
            </motion.div>
          )}

          {apparitionIdx === 1 && (
            <motion.div
              key="doom-app-hero"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 1.0 }}
              animate={reducedMotion ? { opacity: 0.36 } : { opacity: 0.42, y: 0, scale: 1.04 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 1.06 }}
              transition={{ duration: reducedMotion ? 0.5 : 2.8, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex items-end justify-center select-none will-change-transform"
              style={{
                mixBlendMode: 'screen',
                filter: 'contrast(1.06) brightness(0.82) saturate(0.85)',
                WebkitMaskImage:
                  'radial-gradient(ellipse 68% 78% at 50% 42%, rgba(0,0,0,1) 28%, rgba(0,0,0,0.42) 60%, rgba(0,0,0,0) 94%)',
                maskImage:
                  'radial-gradient(ellipse 68% 78% at 50% 42%, rgba(0,0,0,1) 28%, rgba(0,0,0,0.42) 60%, rgba(0,0,0,0) 94%)',
              }}
            >
              <img
                src="./images/doom-hero.png"
                alt=""
                draggable={false}
                className="h-[92vh] w-full max-w-[1600px] object-cover object-top"
              />
            </motion.div>
          )}

          {apparitionIdx === 2 && (
            <motion.div
              key="doom-app-monolith"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 26, scale: 1.0 }}
              animate={reducedMotion ? { opacity: 0.44 } : { opacity: 0.54, x: 0, scale: 1.04 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 18, scale: 1.06 }}
              transition={{ duration: reducedMotion ? 0.5 : 2.6, ease: [0.22, 1, 0.36, 1] }}
              className="absolute -right-[2vw] bottom-0 h-[92vh] max-h-[900px] w-auto select-none will-change-transform"
              style={{
                mixBlendMode: 'lighten',
                filter: 'contrast(1.12) brightness(0.88)',
                WebkitMaskImage:
                  'radial-gradient(ellipse 74% 84% at 56% 48%, rgba(0,0,0,1) 34%, rgba(0,0,0,0.45) 64%, rgba(0,0,0,0) 96%)',
                maskImage:
                  'radial-gradient(ellipse 74% 84% at 56% 48%, rgba(0,0,0,1) 34%, rgba(0,0,0,0.45) 64%, rgba(0,0,0,0) 96%)',
              }}
            >
              <img
                src="./images/doom-monolith.png"
                alt=""
                draggable={false}
                className="h-full w-auto object-contain object-right-bottom"
              />
            </motion.div>
          )}

          {apparitionIdx === 3 && (
            <motion.div
              key="doom-app-eye"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 28, scale: 1.0 }}
              animate={reducedMotion ? { opacity: 0.44 } : { opacity: 0.52, x: 0, scale: 1.03 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 18, scale: 1.06 }}
              transition={{ duration: reducedMotion ? 0.5 : 2.8, ease: [0.22, 1, 0.36, 1] }}
              className="absolute right-0 bottom-0 h-[92vh] max-h-[900px] w-auto select-none will-change-transform"
              style={{
                mixBlendMode: 'screen',
                filter: 'contrast(1.1) brightness(0.82) saturate(0.9)',
                WebkitMaskImage:
                  'radial-gradient(ellipse 82% 86% at 88% 46%, rgba(0,0,0,1) 34%, rgba(0,0,0,0.45) 62%, rgba(0,0,0,0) 96%)',
                maskImage:
                  'radial-gradient(ellipse 82% 86% at 88% 46%, rgba(0,0,0,1) 34%, rgba(0,0,0,0.45) 62%, rgba(0,0,0,0) 96%)',
              }}
            >
              <img
                src="./images/doom-eye.png"
                alt=""
                draggable={false}
                className="h-full w-auto object-contain object-right-bottom"
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Soft bottom mist veil so figures sit naturally inside the reflective obsidian floor */}
        <div
          className="absolute inset-x-0 bottom-0 h-[28vh]"
          style={{
            background:
              'linear-gradient(to top, rgba(2,6,4,0.88) 0%, rgba(2,8,5,0.42) 48%, transparent 100%)',
          }}
        />
      </div>

      {/* Custom blended 3-plane parallax rain overlay with wet-floor ripples */}
      <canvas
        ref={rainCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full block"
        style={{ mixBlendMode: 'screen', opacity: 0.72 }}
      />

      {/* Refined forged-metal astrolabe framing the active lyric */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-[14vh]">
        <svg
          ref={astrolabeRef}
          viewBox="0 0 600 600"
          className="h-[68vmin] w-[68vmin] opacity-[0.72] will-change-transform"
          style={{
            filter: 'drop-shadow(0 0 18px rgba(16,185,129,0.2))',
          }}
        >
          <defs>
            <linearGradient id="doomMetal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.45" />
              <stop offset="45%" stopColor="#10b981" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#334155" stopOpacity="0.35" />
            </linearGradient>
            <linearGradient id="doomHex" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#064e3b" stopOpacity="0.35" />
              <stop offset="50%" stopColor="#84cc16" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.52" />
            </linearGradient>
          </defs>

          <g ref={ringOuterRef} style={{ transformOrigin: '300px 300px' }}>
            <circle cx="300" cy="300" r="258" fill="none" stroke="url(#doomMetal)" strokeWidth="0.9" opacity="0.55" />
            <circle cx="300" cy="300" r="236" fill="none" stroke="#10b981" strokeWidth="0.6" strokeOpacity="0.22" />
            {ticks.map((tk, idx) => (
              <line
                key={idx}
                x1={tk.x1}
                y1={tk.y1}
                x2={tk.x2}
                y2={tk.y2}
                stroke={tk.major ? '#84cc16' : '#10b981'}
                strokeWidth={tk.major ? 1.25 : 0.65}
                strokeOpacity={tk.major ? 0.55 : 0.28}
              />
            ))}
          </g>

          <g ref={ringMidRef} style={{ transformOrigin: '300px 300px' }}>
            <polygon
              points="300,98 475,199 475,401 300,502 125,401 125,199"
              fill="none"
              stroke="url(#doomHex)"
              strokeWidth="1.2"
              opacity="0.34"
            />
            <polygon
              points="300,118 457,209 457,391 300,482 143,391 143,209"
              fill="none"
              stroke="#10b981"
              strokeWidth="0.65"
              strokeDasharray="10 18"
              opacity="0.32"
            />
          </g>

          <g ref={ringInnerRef} style={{ transformOrigin: '300px 300px' }}>
            <circle
              cx="300"
              cy="300"
              r="168"
              fill="none"
              stroke="#10b981"
              strokeWidth="1.15"
              strokeDasharray="68 42 14 42"
              strokeOpacity="0.4"
            />
            <circle
              cx="300"
              cy="300"
              r="156"
              fill="none"
              stroke={accentHex}
              strokeWidth="0.55"
              strokeDasharray="4 22"
              strokeOpacity="0.34"
            />
          </g>
        </svg>
      </div>

      {/* Soft cinematic edge vignette matching CLEFLYRIC's visual stages */}
      <div className="pointer-events-none absolute inset-0 cinematic-vignette opacity-75" />

      {/* Deep contrast scrim behind the active lyric */}
      <div
        ref={lyricGlowRef}
        className="pointer-events-none absolute inset-0 will-change-[opacity]"
        style={{
          background:
            'radial-gradient(ellipse 58% 34% at 50% 43%, rgba(2,7,5,0.68) 0%, rgba(2,7,5,0.52) 44%, rgba(16,185,129,0.08) 66%, transparent 100%)',
        }}
      />

      {/* Centered current-lyric stage (track info & progress handled by CLEFLYRIC's bottom dock) */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col items-center justify-center px-6 sm:px-14 pb-[14vh] text-center">
        {!track ? null : currentLine ? (
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.button
              type="button"
              key={`doom-lyric-${activeIndex}`}
              onClick={() => {
                if (activeLineObj?.timeMs !== null && activeLineObj?.timeMs !== undefined) {
                  seekToLine(activeLineObj.timeMs);
                }
              }}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={
                reducedMotion
                  ? { opacity: 0, transition: { duration: 0.08 } }
                  : { opacity: 0, y: -8, transition: { duration: 0.1, ease: 'easeOut' } }
              }
              transition={{ duration: reducedMotion ? 0.1 : 0.15, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto flex max-w-4xl flex-wrap items-center justify-center gap-x-[0.28em] gap-y-1 border-0 bg-transparent py-1 px-0 font-display text-3xl sm:text-5xl md:text-[3.4rem] font-bold leading-[1.22] tracking-[-0.02em] text-white focus:outline-none will-change-[transform,opacity] ${
                activeLineObj?.timeMs !== null ? 'cursor-pointer' : ''
              }`}
              style={{
                textShadow: `0 2px 12px rgba(0,0,0,0.94), 0 0 22px rgba(16,185,129,0.44), 0 0 38px ${accentHex}2a`,
              }}
            >
              {currentWords.map((word, idx) => (
                <motion.span
                  key={`${activeIndex}-${idx}`}
                  initial={reducedMotion ? false : { opacity: 0.35, y: 5 }}
                  animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.12,
                    delay: reducedMotion ? 0 : Math.min(idx * 0.012, 0.06),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="bg-gradient-to-b from-white via-white to-emerald-200/90 bg-clip-text text-transparent"
                >
                  {word}
                </motion.span>
              ))}
            </motion.button>
          </AnimatePresence>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <p
              className="bg-gradient-to-b from-white via-emerald-50 to-emerald-300/90 bg-clip-text font-display text-3xl sm:text-5xl font-bold tracking-tight text-transparent"
              style={{ textShadow: `0 2px 18px rgba(16,185,129,0.38)` }}
            >
              {track.title}
            </p>
            <p className="text-xs uppercase tracking-[0.28em] text-white/60">
              {track.artist}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
