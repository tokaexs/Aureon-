import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useSonoraStore } from '@/store/useSonoraStore';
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
  cssFrom: string;
  cssTo: string;
  glowA: string;
  glowB: string;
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
  return `${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)}`;
}

const PRISM_THEME: PlasmaTheme = {
  core: [0.86, 0.995, 1.0],
  a: [0.02, 0.84, 1.0],
  b: [0.18, 0.44, 1.0],
  c: [0.56, 0.22, 0.98],
  d: [0.98, 0.26, 0.88],
  pink: [1.0, 0.62, 0.96],
  cssFrom: '#cffafe',
  cssTo: '#f5d0fe',
  glowA: '56,189,248',
  glowB: '232,121,249',
};

const RED_BLACK_THEME: PlasmaTheme = {
  core: [1.0, 0.9, 0.9],
  a: [1.0, 0.14, 0.26],
  b: [0.88, 0.04, 0.18],
  c: [0.65, 0.04, 0.12],
  d: [1.0, 0.3, 0.14],
  pink: [1.0, 0.62, 0.58],
  cssFrom: '#fecdd3',
  cssTo: '#fed7aa',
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
  cssFrom: '#ffe4e6',
  cssTo: '#f5d0fe',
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
  cssFrom: '#e0f2fe',
  cssTo: '#c7d2fe',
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
  for (int i = 0; i < 6; i++) {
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

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float edgeDist = abs(uv.x - 0.5) * 2.0;
  float bandAmp = sampleBand(edgeDist);

  // Non-repeating incommensurate multi-rate flow (continuously evolving, never loops)
  float t = uTime;
  float tA = t * 0.52;
  float tB = t * 0.317;
  float tC = t * 0.193;
  float tD = t * 0.743;

  vec2 q = vec2(p.x * 2.25, p.y * 2.95);
  vec2 flow1 = vec2(tA * 0.95 + sin(tC * 1.618) * 1.4, cos(tB * 1.13) * 0.55);
  vec2 flow2 = vec2(-tB * 0.85 + cos(tC * 2.11) * 1.1, sin(tA * 0.618) * 0.65);

  vec2 warp1 = vec2(
    fbm(q + flow1),
    fbm(q + flow2 + vec2(5.2, 1.3))
  );
  vec2 warp2 = vec2(
    fbm(q * 1.15 + 2.35 * warp1 + vec2(tC * 1.37, -tB * 0.91)),
    fbm(q * 1.12 + 2.25 * warp1 + vec2(-tD * 0.42, tC * 1.71))
  );

  float outerSmoke = fbm(q * 1.05 + 1.95 * warp2 + vec2(tB * 0.55, -tC * 0.35));
  float innerFilaments = fbm(q * 3.4 - 1.45 * warp1 + vec2(-tD * 0.95, sin(tC * 1.4) * 1.2));
  float microWisps = fbm(q * 5.2 + 1.1 * warp2 + vec2(tD * 1.25, tB * 0.7));

  float spineWave =
    (warp1.y - 0.5) * (0.1 + uBass * 0.12 + bandAmp * 0.08) +
    (warp2.y - 0.5) * (0.045 + uMid * 0.05) +
    sin(p.x * 3.7 + tA * 2.3) * 0.011 +
    sin(p.x * 6.9 - tD * 1.9 + warp1.x * 3.0) * (0.008 + uHigh * 0.018);

  float dist = abs(p.y - spineWave);

  float widthEnv = (0.15 + uBass * 0.12 + bandAmp * 0.13 + edgeDist * 0.065) * (0.88 + 0.28 * uIntensity);
  float plume = exp(-pow(dist / max(widthEnv, 0.04), 1.32));
  float smokeBody = plume * pow(smoothstep(0.16, 0.88, outerSmoke), 1.22);
  float wispy = exp(-pow(dist / (widthEnv * 1.75), 1.15)) * pow(smoothstep(0.3, 0.9, innerFilaments), 1.65) * 0.95;
  float sparkWisps = exp(-pow(dist / (widthEnv * 0.65), 1.4)) * pow(smoothstep(0.55, 0.95, microWisps), 2.2) * (0.85 + uHigh * 0.7);

  float surge = 0.5 + 0.5 * sin(p.x * 1.9 - tA * 1.7 + sin(tC * 2.3) * 3.2);
  float coreTight = exp(-dist * (42.0 - uBeat * 10.0 - uBass * 8.0));
  float coreGlow = exp(-dist * (9.5 - uBass * 2.8)) * (0.55 + bandAmp * 0.45 + uBeat * 0.28 + surge * 0.18);

  // Dynamic theme-reactive plasma color ramp with subtle organic phase breathing
  float breath = sin(tC * 1.1) * 0.06;
  float colorPos = clamp(edgeDist + (warp1.x - 0.5) * 0.2 + breath, 0.0, 1.0);
  vec3 plasmaCol = mix(uColA, uColB, smoothstep(0.14, 0.44, colorPos));
  plasmaCol = mix(plasmaCol, uColC, smoothstep(0.36, 0.68, colorPos));
  plasmaCol = mix(plasmaCol, uColD, smoothstep(0.6, 0.94, colorPos));

  vec3 spineCol = mix(uCore, uPink, smoothstep(0.62, 1.0, edgeDist));
  vec3 ambientHaze = mix(uColA * 0.035, uColD * 0.1, smoothstep(0.22, 1.0, edgeDist)) * exp(-dist * 2.1);

  vec3 col = vec3(0.008, 0.004, 0.018);
  col += ambientHaze;
  col += plasmaCol * (smokeBody * 1.4 + wispy * 1.18 + sparkWisps * 0.95);
  col += plasmaCol * coreGlow * 1.12;
  col += spineCol * coreTight * (1.6 + uBeat * 0.48);

  col = 1.0 - exp(-col * 1.15);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function PlasmaWaveStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const track = useSonoraStore((s) => s.playback.track);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);
  const animationIntensity = useSonoraStore((s) => s.settings.animationIntensity);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const performanceMode = useSonoraStore((s) => s.settings.performanceMode);
  const themePreset = useSonoraStore((s) => s.settings.themePreset);
  const palette = useSonoraStore((s) => s.palette);
  const mood = useSonoraStore((s) => s.vibe.mood);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);

  const [beatGlow, setBeatGlow] = useState(0);

  const profile = useMemo(() => getSongThemeProfile(track?.id, vibeEnergy), [track?.id, vibeEnergy]);

  const activeTheme = useMemo<PlasmaTheme>(() => {
    if (themePreset === 'red-black') return RED_BLACK_THEME;
    if (themePreset === 'party-prism') return PRISM_THEME;
    if (themePreset === 'auto') {
      if (mood === 'pop-party') return profile.seed % 3 === 0 ? PRISM_THEME : RED_BLACK_THEME;
      if (mood === 'romantic') return ROMANTIC_THEME;
      if (mood === 'sad') return SAD_THEME;
    }
    const p = hexToRgbNorm(palette.primary, PRISM_THEME.a);
    const s = hexToRgbNorm(palette.secondary, PRISM_THEME.c);
    const ac = hexToRgbNorm(palette.accent, PRISM_THEME.d);
    const white: Rgb = [1, 1, 1];
    return {
      core: mixRgb(ac, white, 0.72),
      a: ac,
      b: mixRgb(ac, p, 0.5),
      c: p,
      d: s,
      pink: mixRgb(s, white, 0.55),
      cssFrom: palette.accent || '#cffafe',
      cssTo: palette.primary || '#f5d0fe',
      glowA: rgbToTriplet(ac),
      glowB: rgbToTriplet(p),
    };
  }, [themePreset, mood, profile.seed, palette]);

  const { lyrics, activeIndex: activeIdx } = useSyncedLyricIndex();
  const lyricWindow = useMemo(() => {
    if (!lyrics?.isSynced || !lyrics.lines.length) {
      return { prev: null, current: null, next: null };
    }
    const lines = lyrics.lines;
    return {
      prev: activeIdx > 0 ? lines[activeIdx - 1]?.text?.trim() || null : null,
      current: activeIdx >= 0 ? lines[activeIdx]?.text?.trim() || null : null,
      next:
        activeIdx >= 0 && activeIdx + 1 < lines.length
          ? lines[activeIdx + 1]?.text?.trim() || null
          : null,
    };
  }, [lyrics, activeIdx]);

  const currentWords = useMemo(
    () => (lyricWindow.current ? lyricWindow.current.split(/\s+/).filter(Boolean) : []),
    [lyricWindow]
  );

  const liveRef = useRef({
    isPlaying,
    intensity: animationIntensity,
    reducedMotion,
    performanceMode,
    theme: activeTheme,
  });
  liveRef.current = {
    isPlaying,
    intensity: animationIntensity,
    reducedMotion,
    performanceMode,
    theme: activeTheme,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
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
    let uiAccum = 0;

    const resize = () => {
      const mode = liveRef.current.performanceMode;
      const scale = mode === 'low' ? 0.65 : mode === 'balanced' ? 0.85 : Math.min(window.devicePixelRatio || 1, 1.75);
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
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { isPlaying: playing, intensity, reducedMotion: rm, theme: targetTheme } = liveRef.current;

      elapsed += dt * (rm ? 0.45 : playing ? 1.05 : 0.62);
      const sample = audioEngine.sample(dt, intensity, undefined, playing);

      const bands = sample.bands;
      for (let i = 0; i < 16; i++) {
        const idx = Math.min(bands.length - 1, Math.floor((i / 15) * (bands.length - 1)));
        const target = playing ? Math.min(1, (bands[idx] ?? 0) * (0.9 + intensity * 0.4)) : 0.16;
        energy[i] += (target - energy[i]) * Math.min(1, dt * 10);
      }

      uiAccum += dt;
      if (uiAccum >= 0.06) {
        uiAccum = 0;
        setBeatGlow(playing && !rm ? sample.beatPulse * 0.6 + sample.bass * 0.4 : 0);
      }

      const ck = Math.min(1, dt * 3.5);
      lerpVec(curCore, targetTheme.core, ck);
      lerpVec(curA, targetTheme.a, ck);
      lerpVec(curB, targetTheme.b, ck);
      lerpVec(curC, targetTheme.c, ck);
      lerpVec(curD, targetTheme.d, ck);
      lerpVec(curPink, targetTheme.pink, ck);

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uBass, playing ? sample.bass : 0.14);
      gl.uniform1f(uMid, playing ? sample.mid : 0.12);
      gl.uniform1f(uHigh, playing ? sample.high : 0.1);
      gl.uniform1f(uBeat, playing && !rm ? sample.beatPulse : 0);
      gl.uniform1f(uIntensity, intensity);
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

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#020105] select-none">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full block" />

      {/* Minimal top-center glass track identity pill */}
      {track && (
        <div className="pointer-events-none absolute inset-x-0 top-16 sm:top-[72px] flex justify-center px-6">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/12 bg-black/40 px-3.5 py-1.5 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
            {track.albumArtUrl && (
              <img
                src={track.albumArtUrl}
                alt={track.album}
                className="h-5 w-5 rounded-full object-cover ring-1 ring-white/25"
              />
            )}
            <span className="max-w-[200px] truncate text-[11px] font-semibold text-white/90">
              {track.title}
            </span>
            <span className="text-white/30">•</span>
            <span className="max-w-[160px] truncate text-[11px] text-white/55">
              {track.artist}
            </span>
          </div>
        </div>
      )}

      {/* Premium kinetic synced lyrics floating above the plasma spine */}
      {lyricWindow.current && (
        <div className="pointer-events-none absolute inset-x-0 top-[14%] bottom-[52%] flex flex-col items-center justify-end gap-3 px-6 sm:px-12 text-center">
          <AnimatePresence mode="wait">
            {lyricWindow.prev && (
              <motion.p
                key={`prev-${activeIdx}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 0.34, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="max-w-2xl truncate text-sm sm:text-base font-medium tracking-wide text-cyan-100/80 blur-[0.4px]"
              >
                {lyricWindow.prev}
              </motion.p>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            <motion.div
              key={`curr-${activeIdx}`}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -18, scale: 0.97, filter: 'blur(6px)' }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
              className="flex max-w-4xl flex-wrap items-center justify-center gap-x-[0.3em] gap-y-1 font-display text-2xl sm:text-4xl md:text-[2.75rem] font-bold leading-[1.15] tracking-tight"
              style={{
                filter: `drop-shadow(0 0 ${18 + beatGlow * 26}px rgba(${activeTheme.glowA},${
                  0.45 + beatGlow * 0.35
                })) drop-shadow(0 0 ${28 + beatGlow * 20}px rgba(${activeTheme.glowB},${
                  0.25 + beatGlow * 0.25
                }))`,
              }}
            >
              {currentWords.map((word, idx) => (
                <motion.span
                  key={`${activeIdx}-${idx}`}
                  initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  transition={{
                    duration: 0.32,
                    delay: Math.min(idx * 0.045, 0.32),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{
                    backgroundImage: `linear-gradient(90deg, ${activeTheme.cssFrom}, #ffffff, ${activeTheme.cssTo})`,
                  }}
                  className="bg-clip-text text-transparent"
                >
                  {word}
                </motion.span>
              ))}
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {/* Upcoming preview line gracefully positioned just below the plasma spine */}
      {lyricWindow.next && (
        <div className="pointer-events-none absolute inset-x-0 top-[63%] flex justify-center px-6 sm:px-12 text-center">
          <AnimatePresence mode="wait">
            <motion.p
              key={`next-${activeIdx}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 0.42, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-2xl truncate text-base sm:text-lg font-medium tracking-wide text-white/75 drop-shadow-[0_0_16px_rgba(232,121,249,0.28)]"
            >
              {lyricWindow.next}
            </motion.p>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
