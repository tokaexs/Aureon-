import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { getSongThemeProfile } from '@/utils/songThemeProfile';

type Rgb = [number, number, number];

interface PlasmaTheme {
  core: Rgb;
  a: Rgb;
  b: Rgb;
  c: Rgb;
  d: Rgb;
  pink: Rgb;
  glowA: string;
  glowB: string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function hexToRgbNorm(hex: string, fallback: Rgb): Rgb {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return fallback;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return fallback;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function rgbToTriplet(c: Rgb): string {
  return `${Math.round(clamp01(c[0]) * 255)},${Math.round(clamp01(c[1]) * 255)},${Math.round(
    clamp01(c[2]) * 255
  )}`;
}

/**
 * Keeps plasma palette colors vivid and balanced across dark and pale album covers:
 * dark covers still radiate molten energy and bright covers never wash out white lyrics.
 */
function clampPlasmaRgb(rgb: Rgb, minLum = 0.34, maxLum = 0.78, minSat = 0.45): Rgb {
  let r = clamp01(rgb[0]);
  let g = clamp01(rgb[1]);
  let b = clamp01(rgb[2]);

  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

  // Boost chroma gently for desaturated/gray covers
  const chroma = maxC - minC;
  const targetChroma = minSat * Math.max(0.3, maxC);
  if (chroma > 0.002 && chroma < targetChroma) {
    const satScale = Math.min(2.6, targetChroma / chroma);
    r = clamp01(lum + (r - lum) * satScale);
    g = clamp01(lum + (g - lum) * satScale);
    b = clamp01(lum + (b - lum) * satScale);
  }

  // Clamp perceptual luminance cleanly into [minLum, maxLum]
  const curLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (curLum < 0.005) {
    return [minLum * 0.9, minLum * 0.65, minLum * 1.15];
  }
  if (curLum < minLum) {
    const k = minLum / curLum;
    r = clamp01(r * k);
    g = clamp01(g * k);
    b = clamp01(b * k);
  } else if (curLum > maxLum) {
    const k = maxLum / curLum;
    r = clamp01(r * k);
    g = clamp01(g * k);
    b = clamp01(b * k);
  }
  return [r, g, b];
}

const PRISM_THEME: PlasmaTheme = {
  core: [0.88, 0.995, 1.0],
  a: [0.02, 0.84, 1.0],
  b: [0.18, 0.44, 1.0],
  c: [0.56, 0.22, 0.98],
  d: [0.98, 0.26, 0.88],
  pink: [1.0, 0.64, 0.96],
  glowA: '56,189,248',
  glowB: '232,121,249',
};

const RED_BLACK_THEME: PlasmaTheme = {
  core: [1.0, 0.91, 0.91],
  a: [1.0, 0.14, 0.26],
  b: [0.88, 0.04, 0.18],
  c: [0.65, 0.04, 0.12],
  d: [1.0, 0.3, 0.14],
  pink: [1.0, 0.62, 0.58],
  glowA: '255,30,66',
  glowB: '255,107,53',
};

const ROMANTIC_THEME: PlasmaTheme = {
  core: [1.0, 0.92, 0.96],
  a: [0.98, 0.44, 0.58],
  b: [0.9, 0.14, 0.34],
  c: [0.62, 0.18, 0.88],
  d: [0.96, 0.42, 0.74],
  pink: [1.0, 0.78, 0.9],
  glowA: '251,113,133',
  glowB: '168,85,247',
};

const SAD_THEME: PlasmaTheme = {
  core: [0.9, 0.96, 1.0],
  a: [0.22, 0.74, 0.98],
  b: [0.22, 0.48, 0.95],
  c: [0.31, 0.28, 0.9],
  d: [0.46, 0.32, 0.92],
  pink: [0.76, 0.86, 1.0],
  glowA: '56,189,248',
  glowB: '129,140,248',
};

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

function buildFragSrc(octaves: number): string {
  const safeOct = Math.max(3, Math.min(6, Math.round(octaves)));
  return `
precision highp float;
#define FBM_OCTAVES ${safeOct}
varying vec2 vUv;

uniform vec2 uRes;
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeat;
uniform float uDownbeat;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uShockPos;
uniform float uShockStrength;
uniform vec2 uParallax;
uniform float uEnergy[16];
uniform vec3 uCore;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;
uniform vec3 uPink;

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
  for (int i = 0; i < FBM_OCTAVES; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(1.73, 9.21);
    a *= 0.5;
  }
  return v;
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

float emberGrid(vec2 p, float scale, float speed, float t, float highE) {
  vec2 uv = p * scale;
  uv.y -= t * speed;
  uv.x += sin(uv.y * 1.15 + t * 0.8) * 0.35;
  vec2 id = floor(uv);
  vec2 gv = fract(uv) - 0.5;
  float n = hash(id);
  float active = smoothstep(0.76 - highE * 0.14, 0.99, n);
  vec2 off = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.62;
  float d = length(gv - off);
  float dotGlow = exp(-d * d * 72.0) * active;
  float twinkle = 0.55 + 0.45 * sin(t * (2.6 + n * 4.5) + n * 29.0);
  return dotGlow * twinkle;
}

float emberLayer(vec2 p, float waveY, float t, float highE) {
  float dy = p.y - waveY;
  float mask = smoothstep(-0.03, 0.06, dy) * exp(-max(0.0, dy) * 3.4);
  if (mask < 0.004) return 0.0;
  float e1 = emberGrid(p, 11.0, 0.72 + highE * 0.55, t, highE);
  float e2 = emberGrid(p + vec2(3.7, 1.9), 18.0, 1.05 + highE * 0.85, t, highE);
  return (e1 * 0.8 + e2 * 0.55) * mask * (0.38 + highE * 0.78);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float edgeDist = abs(uv.x - 0.5) * 2.0;
  float bandAmp = sampleBand(edgeDist);

  float t = uTime;
  float tA = t * 0.52;
  float tB = t * 0.317;
  float tC = t * 0.193;
  float tD = t * 0.743;

  // ========== LAYER 1: Deep Background Nebula / Atmospheric Haze (#04030a void) ==========
  vec2 pBg = p + uParallax * 0.35;
  vec2 qBg = vec2(pBg.x * 1.15, pBg.y * 1.45);
  float neb1 = fbm(qBg + vec2(tC * 0.55, -tB * 0.25));
  float neb2 = fbm(qBg * 1.75 + neb1 * 1.65 - vec2(tB * 0.35, tC * 0.22));
  float nebCloud = pow(smoothstep(0.28, 0.92, neb1 * 0.55 + neb2 * 0.55), 1.45);

  vec3 voidBase = vec3(0.0157, 0.0118, 0.0392);
  vec3 nebCol = mix(uColC, uColD, smoothstep(0.2, 0.85, neb2));
  float bgVig = 1.0 - smoothstep(0.28, 1.18, length(pBg * vec2(0.75, 1.0)));

  vec3 col = voidBase;
  col += nebCol * nebCloud * (0.14 + uBass * 0.08 + uDownbeat * 0.06) * (0.28 + 0.72 * bgVig);

  // ========== LAYER 2: Mid-Plane Volumetric Plasma Ribbon + Prism Iridescence ==========
  float horizonY = -0.10;
  vec2 pMid = p + uParallax * 0.85;
  vec2 q = vec2(pMid.x * 2.15, (pMid.y - horizonY) * 2.95);
  vec2 flow1 = vec2(tA * 0.88 + sin(tC * 1.618) * 1.3, cos(tB * 1.13) * 0.52);
  vec2 flow2 = vec2(-tB * 0.78 + cos(tC * 2.11) * 1.0, sin(tA * 0.618) * 0.62);

  vec2 warp1 = vec2(
    fbm(q + flow1),
    fbm(q + flow2 + vec2(5.2, 1.3))
  );
  vec2 warp2 = vec2(
    fbm(q * 1.15 + (2.1 + uMid * 0.45) * warp1 + vec2(tC * 1.32, -tB * 0.86)),
    fbm(q * 1.12 + (2.0 + uMid * 0.42) * warp1 + vec2(-tD * 0.38, tC * 1.64))
  );

  float outerSmoke = fbm(q * 1.05 + 1.9 * warp2 + vec2(tB * 0.52, -tC * 0.32));
  float innerFilaments = fbm(q * 3.2 - 1.42 * warp1 + vec2(-tD * 0.9, sin(tC * 1.35) * 1.1));
  float microWisps = fbm(q * 4.8 + 1.08 * warp2 + vec2(tD * 1.15, tB * 0.65));

  float silkAmp = 0.08 + uMid * 0.075 + uBass * 0.09 + bandAmp * 0.065;
  float spineWave =
    horizonY +
    (warp1.y - 0.5) * silkAmp +
    (warp2.y - 0.5) * (0.04 + uMid * 0.055) +
    sin(pMid.x * 3.4 + tA * 2.1) * 0.012 +
    sin(pMid.x * 6.4 - tD * 1.7 + warp1.x * 2.6) * (0.007 + uHigh * 0.016);

  float relY = pMid.y - spineWave;
  float dist = abs(relY);

  // Chromatic iridescence / prism dispersion offsets along wave crest
  float dispOff = 0.011 + uBeat * 0.006 + uMid * 0.005;
  float distR = abs(relY - dispOff);
  float distG = dist;
  float distB = abs(relY + dispOff);

  float widthEnv =
    (0.125 + uBass * 0.10 + bandAmp * 0.11 + edgeDist * 0.05) *
    (0.86 + 0.24 * uIntensity);
  float plume = exp(-pow(dist / max(widthEnv, 0.038), 1.34));
  float smokeBody = plume * pow(smoothstep(0.18, 0.88, outerSmoke), 1.24);
  float wispy =
    exp(-pow(dist / (widthEnv * 1.72), 1.15)) *
    pow(smoothstep(0.32, 0.9, innerFilaments), 1.65) * 0.88;
  float sparkWisps =
    exp(-pow(dist / (widthEnv * 0.68), 1.38)) *
    pow(smoothstep(0.56, 0.95, microWisps), 2.15) * (0.78 + uHigh * 0.65);

  float breath = sin(tC * 1.1) * 0.06;
  float colorPos = clamp(edgeDist + (warp1.x - 0.5) * 0.22 + breath, 0.0, 1.0);
  vec3 plasmaCol = mix(uColA, uColB, smoothstep(0.12, 0.42, colorPos));
  plasmaCol = mix(plasmaCol, uColC, smoothstep(0.35, 0.68, colorPos));
  plasmaCol = mix(plasmaCol, uColD, smoothstep(0.6, 0.95, colorPos));

  float crestR = exp(-distR * (22.0 - uMid * 4.0));
  float crestG = exp(-distG * (24.0 - uMid * 4.0));
  float crestB = exp(-distB * (22.0 - uMid * 4.0));
  vec3 prismEdge =
    uColA * crestB * 0.36 +
    mix(uColD, uPink, 0.45) * crestR * 0.34 +
    plasmaCol * crestG * 0.22;

  col += plasmaCol * (smokeBody * 1.26 + wispy * 1.05 + sparkWisps * 0.85);
  col += prismEdge * (0.45 + uMid * 0.35 + uBeat * 0.25);

  // ========== LAYER 3: Foreground Plasma Core Spine + Travelling Shockwave Surge ==========
  float shockWave =
    exp(-pow((abs(pMid.x) - uShockPos) * 5.2, 2.0)) *
    uShockStrength *
    (1.0 - uReducedMotion);
  float waveSurge = 0.5 + 0.5 * sin(pMid.x * 1.9 - tA * 1.7 + sin(tC * 2.2) * 2.8);

  float coreTight = exp(-dist * (46.0 - uBeat * 10.0 - uBass * 7.0 - shockWave * 11.0));
  float coreGlow =
    exp(-dist * (9.5 - uBass * 2.5)) *
    (0.50 + bandAmp * 0.42 + uBeat * 0.28 + uDownbeat * 0.24 + waveSurge * 0.14 + shockWave * 0.65);

  vec3 spineCol = mix(uCore, uPink, smoothstep(0.62, 1.0, edgeDist));
  vec3 shockCol = mix(uCore, vec3(1.0, 0.98, 0.95), 0.62);
  col += plasmaCol * coreGlow * 1.08;
  col += spineCol * coreTight * (1.52 + uBeat * 0.44 + uDownbeat * 0.36);
  col += shockCol * exp(-dist * 20.0) * shockWave * 1.15;

  // Faint dark-glass horizon reflection beneath the wave
  float glassY = horizonY - 0.14;
  float below = glassY - pMid.y;
  if (below > 0.0) {
    float reflDepth = below;
    float ripple =
      sin(pMid.x * 16.0 + t * 2.1 + reflDepth * 26.0) * 0.008 * (1.0 - uReducedMotion) +
      (noise(vec2(pMid.x * 8.0, reflDepth * 22.0 - t * 0.9)) - 0.5) * 0.022;
    float refDist = abs((glassY + reflDepth * 0.92 + ripple) - spineWave);
    float fresnel = exp(-reflDepth * 3.8) * (0.16 + 0.18 * smoothstep(0.0, 0.04, reflDepth));
    float refGlow = exp(-refDist * 10.5) * (0.55 + uBass * 0.35 + uBeat * 0.25);
    float refCore = exp(-refDist * 30.0) * (0.45 + shockWave * 0.65);
    float glassLine = exp(-below * 160.0) * (0.16 + uBass * 0.14);
    col = mix(col, voidBase * 0.85, clamp(smoothstep(0.0, 0.05, below) * 0.42, 0.0, 0.42));
    col += (plasmaCol * refGlow + spineCol * refCore) * fresnel;
    col += mix(uColA, uCore, 0.45) * glassLine;
  }

  // ========== LAYER 4: Rising Plasma Embers / Spark Wisps (uHigh reactive) ==========
  float embers = emberLayer(pMid, spineWave, t, uHigh) * (1.0 - uReducedMotion);
  vec3 emberCol = mix(uPink, uCore, 0.55);
  col += emberCol * embers;

  // Soft outer chamber vignette
  float outerVig = 1.0 - smoothstep(0.45, 1.32, length(p * vec2(0.72, 1.05)));
  col *= (0.42 + 0.58 * outerVig);

  // Filmic tone-map keeping bright peaks smooth and white lyrics readable
  col = 1.0 - exp(-col * 1.18);

  gl_FragColor = vec4(col, 1.0);
}
`;
}

export function PlasmaWaveStage() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const track = useCleflyricStore((s) => s.playback.track);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const themePreset = useCleflyricStore((s) => s.settings.themePreset);
  const palette = useCleflyricStore((s) => s.palette);
  const mood = useCleflyricStore((s) => s.vibe.mood);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);

  const effectiveIntensity = reducedMotion
    ? 0
    : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);

  const profile = useMemo(() => getSongThemeProfile(track?.id, vibeEnergy), [track?.id, vibeEnergy]);

  const activeTheme = useMemo<PlasmaTheme>(() => {
    if (themePreset === 'red-black') return RED_BLACK_THEME;
    if (themePreset === 'party-prism') return PRISM_THEME;

    // 30% mood/profile accent blended with 70% clamped live artwork palette
    const moodRef =
      mood === 'pop-party'
        ? profile.seed % 3 === 0
          ? PRISM_THEME
          : RED_BLACK_THEME
        : mood === 'romantic'
          ? ROMANTIC_THEME
          : mood === 'sad'
            ? SAD_THEME
            : PRISM_THEME;

    const p = clampPlasmaRgb(hexToRgbNorm(palette.primary, moodRef.c));
    const s = clampPlasmaRgb(hexToRgbNorm(palette.secondary, moodRef.d), 0.28, 0.72, 0.42);
    const ac = clampPlasmaRgb(hexToRgbNorm(palette.accent, moodRef.a), 0.36, 0.8, 0.5);

    const a = mixRgb(ac, moodRef.a, 0.3);
    const c = mixRgb(p, moodRef.c, 0.3);
    const d = mixRgb(s, moodRef.d, 0.3);
    const b = mixRgb(a, c, 0.5);
    const white: Rgb = [1, 1, 1];

    return {
      core: mixRgb(a, white, 0.74),
      a,
      b,
      c,
      d,
      pink: mixRgb(d, white, 0.56),
      glowA: rgbToTriplet(a),
      glowB: rgbToTriplet(c),
    };
  }, [themePreset, mood, profile.seed, palette.primary, palette.secondary, palette.accent]);

  const { lyrics, activeIndex: activeIdx, seekToLine } = useSyncedLyricIndex();
  const hasLyrics = Boolean(lyrics && lyrics.lines.length > 0);
  const prevLine = hasLyrics && activeIdx > 0 ? lyrics!.lines[activeIdx - 1] : null;
  const currentLine = hasLyrics && activeIdx >= 0 ? lyrics!.lines[activeIdx] : null;
  const nextLine =
    hasLyrics && activeIdx + 1 < lyrics!.lines.length ? lyrics!.lines[activeIdx + 1] : null;
  const currentLyric = currentLine?.text?.trim() || null;

  const currentWords = useMemo(
    () => (currentLyric ? currentLyric.split(/\s+/).filter(Boolean) : []),
    [currentLyric]
  );

  const liveRef = useRef({
    trackId: track?.id,
    vibeEnergy,
    isPlaying,
    beatSync,
    effectiveIntensity,
    reducedMotion,
    performanceMode,
    theme: activeTheme,
  });
  liveRef.current = {
    trackId: track?.id,
    vibeEnergy,
    isPlaying,
    beatSync,
    effectiveIntensity,
    reducedMotion,
    performanceMode,
    theme: activeTheme,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const octaves = performanceMode === 'low' ? 3 : performanceMode === 'balanced' ? 4 : 6;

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
    const fs = compile(gl.FRAGMENT_SHADER, buildFragSrc(octaves));
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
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
    const uDownbeat = gl.getUniformLocation(prog, 'uDownbeat');
    const uIntensity = gl.getUniformLocation(prog, 'uIntensity');
    const uReducedMotion = gl.getUniformLocation(prog, 'uReducedMotion');
    const uShockPos = gl.getUniformLocation(prog, 'uShockPos');
    const uShockStrength = gl.getUniformLocation(prog, 'uShockStrength');
    const uParallax = gl.getUniformLocation(prog, 'uParallax');
    const uEnergy = gl.getUniformLocation(prog, 'uEnergy[0]');
    const uCore = gl.getUniformLocation(prog, 'uCore');
    const uColA = gl.getUniformLocation(prog, 'uColA');
    const uColB = gl.getUniformLocation(prog, 'uColB');
    const uColC = gl.getUniformLocation(prog, 'uColC');
    const uColD = gl.getUniformLocation(prog, 'uColD');
    const uPink = gl.getUniformLocation(prog, 'uPink');

    const curCore: Rgb = [...liveRef.current.theme.core];
    const curA: Rgb = [...liveRef.current.theme.a];
    const curB: Rgb = [...liveRef.current.theme.b];
    const curC: Rgb = [...liveRef.current.theme.c];
    const curD: Rgb = [...liveRef.current.theme.d];
    const curPink: Rgb = [...liveRef.current.theme.pink];

    const lerpVec = (cur: Rgb, target: Rgb, k: number) => {
      cur[0] += (target[0] - cur[0]) * k;
      cur[1] += (target[1] - cur[1]) * k;
      cur[2] += (target[2] - cur[2]) * k;
    };

    const energy = new Float32Array(16);
    let rafId = 0;
    let last = performance.now();
    let elapsed = 17.3 + Math.random() * 140;
    let smoothBass = 0.16;
    let smoothMid = 0.14;
    let smoothHigh = 0.1;
    let smoothBeat = 0;
    let smoothDownbeat = 0;
    let shockPos = 0;
    let shockStrength = 0;
    let lastBeatIdx = -999;
    let pointerTargetX = 0;
    let pointerTargetY = 0;
    let parallaxX = 0;
    let parallaxY = 0;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const resize = () => {
      const mode = liveRef.current.performanceMode;
      const dpr = window.devicePixelRatio || 1;
      const scale = mode === 'low' ? 0.65 : mode === 'balanced' ? Math.min(dpr, 1.1) : Math.min(dpr, 1.5);
      const w = Math.max(1, Math.floor(canvas.clientWidth * scale));
      const h = Math.max(1, Math.floor(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (liveRef.current.reducedMotion) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      pointerTargetX = (e.clientX / w - 0.5) * 2;
      pointerTargetY = -(e.clientY / h - 0.5) * 2;
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      const {
        trackId: curTrackId,
        vibeEnergy: curVibeEnergy,
        isPlaying: playing,
        beatSync: curBeatSync,
        effectiveIntensity: curEffectiveInt,
        reducedMotion: rm,
        theme: targetTheme,
      } = liveRef.current;

      elapsed += dt * (rm ? 0.35 : playing ? 1.02 : 0.58);

      const sample = curBeatSync
        ? audioEngine.sample(dt, curVibeEnergy, curTrackId, playing)
        : null;
      const reactive = playing && curBeatSync && !rm;
      const intensityScale = rm ? 0 : Math.min(1.5, Math.max(0.25, curEffectiveInt));

      // Smooth exponential damping across all bands & beat signals (zero React re-renders)
      const bassTarget = reactive && sample ? sample.bass * intensityScale : curBeatSync ? 0.14 : 0.16;
      const midTarget = reactive && sample ? sample.mid * intensityScale : curBeatSync ? 0.12 : 0.14;
      const highTarget = reactive && sample ? sample.high * intensityScale : curBeatSync ? 0.08 : 0.1;
      const beatTarget = reactive && sample ? sample.beatPulse * intensityScale : 0;

      const bassRate = bassTarget > smoothBass ? 14 : 5.5;
      const highRate = highTarget > smoothHigh ? 14 : 6.5;
      const beatRate = beatTarget > smoothBeat ? 22 : 6.2;

      smoothBass += (bassTarget - smoothBass) * (1 - Math.exp(-dt * bassRate));
      smoothMid += (midTarget - smoothMid) * (1 - Math.exp(-dt * 7.5));
      smoothHigh += (highTarget - smoothHigh) * (1 - Math.exp(-dt * highRate));
      smoothBeat += (beatTarget - smoothBeat) * (1 - Math.exp(-dt * beatRate));

      if (reactive && sample) {
        if (sample.beatHit && sample.beatIndex !== lastBeatIdx) {
          lastBeatIdx = sample.beatIndex;
          shockPos = 0;
          shockStrength = Math.min(1.25, (sample.isBarDownbeat ? 1.05 : 0.68) * intensityScale);
          if (sample.isBarDownbeat) {
            smoothDownbeat = Math.min(1.2, intensityScale);
          }
        }
      } else {
        smoothDownbeat *= Math.exp(-dt * 6.0);
        shockStrength *= Math.exp(-dt * 6.0);
      }

      smoothDownbeat *= Math.exp(-dt * 4.2);
      if (smoothDownbeat < 0.002) smoothDownbeat = 0;

      if (shockStrength > 0.002) {
        shockPos += dt * (2.6 + smoothBass * 1.1);
        shockStrength *= Math.exp(-dt * 3.12);
      } else {
        shockStrength = 0;
      }

      const energyDamp = 1 - Math.exp(-dt * 10);
      const bands = sample?.bands;
      for (let i = 0; i < 16; i++) {
        let target = 0.16;
        if (reactive && bands && bands.length > 0) {
          const idx = Math.min(bands.length - 1, Math.floor((i / 15) * (bands.length - 1)));
          target = Math.min(1, ((bands[idx] ?? 0) / 255) * (0.85 + intensityScale * 0.4));
        } else if (playing && !curBeatSync) {
          target = 0.2 + 0.08 * Math.sin(elapsed * 0.9 + i * 0.5);
        }
        energy[i] += (target - energy[i]) * energyDamp;
      }

      // Smooth ~650ms RGB lerp on track/theme change
      const ck = 1 - Math.exp(-dt * 4.6);
      lerpVec(curCore, targetTheme.core, ck);
      lerpVec(curA, targetTheme.a, ck);
      lerpVec(curB, targetTheme.b, ck);
      lerpVec(curC, targetTheme.c, ck);
      lerpVec(curD, targetTheme.d, ck);
      lerpVec(curPink, targetTheme.pink, ck);

      // Subtle ambient + pointer parallax (disabled under reducedMotion)
      if (rm) {
        parallaxX = 0;
        parallaxY = 0;
      } else {
        const driftX = Math.sin(elapsed * 0.19) * 0.018;
        const driftY = Math.cos(elapsed * 0.14) * 0.012;
        const tgtPx = driftX + pointerTargetX * 0.042;
        const tgtPy = driftY + pointerTargetY * 0.026;
        const pk = 1 - Math.exp(-dt * 3.5);
        parallaxX += (tgtPx - parallaxX) * pk;
        parallaxY += (tgtPy - parallaxY) * pk;
      }

      // Push live glow CSS variables to DOM with zero React re-renders
      const stageEl = stageRef.current;
      if (stageEl) {
        const beatGlow = reactive ? Math.min(1, smoothBeat * 0.65 + smoothBass * 0.35) : 0;
        stageEl.style.setProperty('--plasma-beat', beatGlow.toFixed(3));
        stageEl.style.setProperty('--plasma-glow-a', rgbToTriplet(curA));
        stageEl.style.setProperty('--plasma-glow-b', rgbToTriplet(curC));
      }

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uBass, Math.min(1.35, smoothBass));
      gl.uniform1f(uMid, Math.min(1.35, smoothMid));
      gl.uniform1f(uHigh, Math.min(1.35, smoothHigh));
      gl.uniform1f(uBeat, Math.min(1.35, smoothBeat));
      gl.uniform1f(uDownbeat, Math.min(1.2, smoothDownbeat));
      gl.uniform1f(uIntensity, rm ? 0.5 : Math.max(0.25, Math.min(1.5, curEffectiveInt)));
      gl.uniform1f(uReducedMotion, rm ? 1 : 0);
      gl.uniform1f(uShockPos, shockPos);
      gl.uniform1f(uShockStrength, shockStrength);
      gl.uniform2f(uParallax, parallaxX, parallaxY);
      gl.uniform1fv(uEnergy, energy);
      gl.uniform3f(uCore, curCore[0], curCore[1], curCore[2]);
      gl.uniform3f(uColA, curA[0], curA[1], curA[2]);
      gl.uniform3f(uColB, curB[0], curB[1], curB[2]);
      gl.uniform3f(uColC, curC[0], curC[1], curC[2]);
      gl.uniform3f(uColD, curD[0], curD[1], curD[2]);
      gl.uniform3f(uPink, curPink[0], curPink[1], curPink[2]);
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
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    startLoop();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      observer.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
    };
  }, [performanceMode]);

  return (
    <div
      ref={stageRef}
      style={
        {
          '--plasma-beat': '0',
          '--plasma-glow-a': activeTheme.glowA,
          '--plasma-glow-b': activeTheme.glowB,
        } as CSSProperties
      }
      className="relative h-full w-full overflow-hidden bg-[#04030a] select-none"
    >
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />

      {/* Soft dark readability scrim behind the lyric stack */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 76% 42% at 50% 34%, rgba(4,3,10,0.68) 0%, rgba(4,3,10,0.24) 58%, transparent 100%)',
        }}
      />

      {/* Synced Lyric Stack in Upper-Center Focal Space (safely framed above PlaybackDock) */}
      {hasLyrics && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 bottom-0 z-10 flex flex-col items-center justify-start px-6 sm:px-14 text-center transition-[padding] duration-300 ${
            hideHud ? 'pt-12 pb-28' : 'pt-20 pb-48 sm:pt-24 sm:pb-52'
          }`}
        >
          <div className="mt-auto mb-auto flex max-w-4xl -translate-y-8 sm:-translate-y-12 flex-col items-center gap-2.5">
            {/* Subtle Previous Lyric Line */}
            {prevLine && (
              <button
                type="button"
                onClick={() => seekToLine(prevLine.timeMs)}
                className="pointer-events-auto max-w-2xl truncate text-sm sm:text-base font-medium leading-[1.35] text-white/30 transition-opacity hover:text-white/65 cursor-pointer"
              >
                {prevLine.text}
              </button>
            )}

            {/* Active Lyric — pure #FFFFFF with subtle plasma under-glow */}
            {currentLyric && (
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.button
                  key={`curr-${track?.id ?? 'idle'}-${activeIdx}`}
                  type="button"
                  onClick={() => seekToLine(currentLine?.timeMs ?? null)}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    reducedMotion
                      ? { opacity: 0, transition: { duration: 0.08 } }
                      : { opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.1 } }
                  }
                  transition={{ duration: reducedMotion ? 0.1 : 0.15, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-auto flex max-w-4xl flex-wrap items-center justify-center gap-x-[0.28em] gap-y-1 border-0 bg-transparent px-2 py-1 font-display text-3xl sm:text-5xl md:text-[3.25rem] font-bold leading-[1.25] tracking-tight cursor-pointer focus:outline-none"
                  style={{
                    color: '#FFFFFF',
                    textShadow:
                      '0 2px 6px rgba(0,0,0,0.96), 0 6px 26px rgba(0,0,0,0.88), 0 10px 28px rgba(var(--plasma-glow-a), calc(0.45 + var(--plasma-beat, 0) * 0.35)), 0 0 38px rgba(var(--plasma-glow-b), calc(0.28 + var(--plasma-beat, 0) * 0.25))',
                  }}
                >
                  {currentWords.map((word, idx) =>
                    reducedMotion ? (
                      <span key={`${activeIdx}-${idx}`} className="text-white">
                        {word}
                      </span>
                    ) : (
                      <motion.span
                        key={`${activeIdx}-${idx}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.2,
                          delay: Math.min(idx * 0.028, 0.18),
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="text-white"
                      >
                        {word}
                      </motion.span>
                    )
                  )}
                </motion.button>
              </AnimatePresence>
            )}

            {/* Subtle Next Lyric Line */}
            {nextLine && (
              <button
                type="button"
                onClick={() => seekToLine(nextLine.timeMs)}
                className="pointer-events-auto max-w-2xl truncate text-sm sm:text-base font-medium leading-[1.35] text-white/28 transition-opacity hover:text-white/65 cursor-pointer"
              >
                {nextLine.text}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
