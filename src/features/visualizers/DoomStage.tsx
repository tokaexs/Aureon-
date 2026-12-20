import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useSonoraStore } from '@/store/useSonoraStore';
import { audioEngine } from '@/utils/audioAnalyser';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  subscribePlaybackClock,
} from '@/utils/playbackClock';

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

// Volumetric cathedral light shaft from upper apex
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

// Rising ember/ash layer with crisp bokeh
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

  // Incommensurate multi-rate continuous clock (never loops)
  float t = uTime;
  float tA = t * 0.27;
  float tB = t * 0.163;
  float tC = t * 0.109;
  float tD = t * 0.43;

  // Color system: Latverian obsidian, forged gunmetal, emerald reactor, antique gold-lime
  vec3 obsidian  = vec3(0.006, 0.014, 0.011);
  vec3 gunmetal  = vec3(0.048, 0.078, 0.072);
  vec3 deepPine  = vec3(0.015, 0.21, 0.145);
  vec3 emerald   = vec3(0.065, 0.74, 0.49);
  vec3 jade      = vec3(0.24, 0.90, 0.66);
  vec3 arcaneGold = vec3(0.56, 0.80, 0.16);
  vec3 coldSilver = vec3(0.68, 0.76, 0.73);

  vec3 col = obsidian;

  // 1. Billowing throne-room smoke (upper + ambient volume)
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

  // 2. Volumetric god-rays slicing from the cathedral crown
  float sway = sin(tC * 1.3) * 0.08;
  float rNoise = fbmFast(vec2(p.x * 2.6 + tB * 0.5, p.y * 1.4 - tA * 0.35));
  float ray1 = godRay(p, vec2(0.0, 0.72), 0.0 + sway * 0.35, 0.04, 0.78, rNoise);
  float ray2 = godRay(p, vec2(-0.34, 0.70), 0.34 + sway * 0.5, 0.025, 0.82, rNoise);
  float ray3 = godRay(p, vec2(0.34, 0.70), -0.34 - sway * 0.4, 0.025, 0.82, rNoise);
  float ray4 = godRay(p, vec2(-0.68, 0.68), 0.52 - sway * 0.3, 0.018, 0.85, rNoise);
  float ray5 = godRay(p, vec2(0.68, 0.68), -0.52 + sway * 0.3, 0.018, 0.85, rNoise);
  float rays = (ray1 * 0.95 + (ray2 + ray3) * 0.62 + (ray4 + ray5) * 0.38);
  col += mix(emerald, jade, 0.32) * rays * (0.24 + uBass * 0.22 + uBeat * 0.18);

  // 3. Subtle arcane lightning veins inside upper smoke on beat/highs
  float boltBand = abs(sin((p.x + w1.x * 0.38) * 5.2 + t * 0.9));
  float boltCore = exp(-pow((boltBand - 0.985) * 140.0, 2.0));
  float boltMask = smoothstep(0.05, 0.45, p.y) * smoothstep(0.62, 0.22, abs(p.x)) * pow(smoothstep(0.52, 0.86, wisps), 2.0);
  col += mix(jade, arcaneGold, 0.22) * boltCore * boltMask * (0.12 + uBeat * 0.42 + uHigh * 0.28);

  // 4. Reflective obsidian floor with perspective hex armor & audio-reactive ripples
  float horizonY = -0.22;
  if (p.y < horizonY) {
    float depth = max(0.025, horizonY - p.y);
    float perspZ = 0.26 / depth;
    vec2 floorUv = vec2(p.x * perspZ * 1.6, perspZ - t * 0.42);
    vec4 fhc = hexCoords(floorUv * 1.45);
    float fEdge = smoothstep(0.075, 0.014, fhc.y);
    float fFade = exp(-depth * 4.4) * smoothstep(1.35, 0.12, abs(p.x));

    // Specular ripple reflecting the overhead emerald light
    float ripple = sin(perspZ * 6.5 - t * 2.4 + fbmFast(floorUv * 1.2) * 3.0);
    float specBand = smoothstep(0.02, 0.25, depth) * exp(-abs(p.x) * (2.6 - uBass * 0.6));
    float refl = (0.28 + 0.22 * ripple) * exp(-depth * 3.2) * specBand;

    // Horizon seam glow
    float horizonLine = exp(-depth * 62.0) * smoothstep(1.15, 0.0, abs(p.x));

    vec3 floorBase = obsidian * 0.72 + gunmetal * 0.18 * exp(-depth * 4.0);
    floorBase += mix(emerald, arcaneGold, 0.18) * fEdge * fFade * (0.28 + uBass * 0.24);
    floorBase += emerald * refl * (0.38 + uBass * 0.35 + uBeat * 0.22);
    floorBase += mix(emerald, coldSilver, 0.35) * horizonLine * (0.38 + uBeat * 0.22);

    // Subtle mirror bleed from upper smoke
    float bandH = sampleBand(clamp(abs(p.x) * 0.9, 0.0, 1.0));
    floorBase += deepPine * bandH * exp(-depth * 5.2) * 0.45;
    col = mix(col, floorBase, smoothstep(horizonY, horizonY - 0.022, p.y));
  } else {
    // Horizon atmospheric mist band
    float hMist = exp(-pow((p.y - horizonY) * 10.5, 2.0));
    col += mix(deepPine, emerald, 0.35) * hMist * (0.26 + uBass * 0.18);
  }

  // 5. Twin subtle audio-reactive spectrum monoliths along horizon line
  float barX = abs(p.x) / max(aspect * 0.5, 0.5);
  float specAmp = sampleBand(clamp(barX * 1.15, 0.0, 1.0));
  float barH = (0.014 + specAmp * 0.085) * (0.75 + uIntensity * 0.4) * smoothstep(0.92, 0.12, barX);
  float barY = p.y - horizonY;
  float barGrid = smoothstep(0.28, 0.52, abs(fract(p.x * 38.0) - 0.5));
  float barMask = smoothstep(barH, barH - 0.008, barY) * smoothstep(-0.004, 0.004, barY) * barGrid;
  float barRefl = smoothstep(barH * 0.65, barH * 0.65 - 0.008, -barY) * smoothstep(-0.004, 0.004, -barY) * barGrid * 0.4;
  col += mix(emerald, arcaneGold, smoothstep(0.0, 0.09, abs(barY))) * (barMask + barRefl) * (0.42 + uBeat * 0.25);

  // 6. Central sculpted emerald aura behind lyric stage
  float coreGlow = exp(-dist * (2.9 - uBass * 0.5)) * (0.22 + uBass * 0.18 + uBeat * 0.14);
  col += emerald * coreGlow;

  // 7. Dual-depth floating embers (foreground bokeh + sharp micro-sparks)
  float embersFar = emberLayer(p, 11.5, 0.34, 0.86, t);
  float embersNear = emberLayer(p + vec2(3.1, 1.7), 6.2, 0.58, 0.91, t);
  col += mix(emerald, arcaneGold, 0.38) * embersFar * (0.5 + uHigh * 0.45);
  col += mix(jade, arcaneGold, 0.52) * embersNear * (0.68 + uHigh * 0.55);

  // 8. Brushed gunmetal cinema vignette + subtle vertical armor edge shadow
  float vig = 1.0 - smoothstep(0.42, 1.24, length(vec2(p.x * 0.88, p.y * 1.05)));
  col *= mix(0.24, 1.0, vig);

  // Smooth filmic roll-off so colors stay rich emerald/gold, never washed white
  col = 1.0 - exp(-col * 1.22);

  // Anti-banding dither
  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) * 0.0045;

  gl_FragColor = vec4(col, 1.0);
}
`;

const formatTime = (ms: number) => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export function DoomStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const track = useSonoraStore((s) => s.playback.track);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);
  const durationMs = useSonoraStore((s) => s.playback.track?.durationMs ?? 0);
  const animationIntensity = useSonoraStore((s) => s.settings.animationIntensity);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const performanceMode = useSonoraStore((s) => s.settings.performanceMode);

  const [beatPulse, setBeatPulse] = useState(0);
  const [progressMs, setProgressMs] = useState(() => getLiveProgressMs());
  const [apparitionIdx, setApparitionIdx] = useState(0);
  const { lyrics, activeIndex } = useSyncedLyricIndex();

  useEffect(() => {
    const id = window.setInterval(() => {
      setApparitionIdx((prev) => (prev + 1) % 3);
    }, 11500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const sync = () => setProgressMs(getLiveProgressMs());
    sync();
    let rafId = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last >= 100) {
        last = now;
        sync();
      }
      rafId = getPlaybackClockSnapshot().isPlaying ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => {
      sync();
      if (rafId) cancelAnimationFrame(rafId);
      if (getPlaybackClockSnapshot().isPlaying) rafId = requestAnimationFrame(loop);
    };
    kick();
    const unsub = subscribePlaybackClock(kick);
    return () => {
      unsub();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [track?.id]);

  const liveRef = useRef({
    isPlaying,
    intensity: animationIntensity,
    reducedMotion,
    performanceMode,
  });
  liveRef.current = {
    isPlaying,
    intensity: animationIntensity,
    reducedMotion,
    performanceMode,
  };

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

    const energy = new Float32Array(16);
    let rafId = 0;
    let last = performance.now();
    let elapsed = 31.4 + Math.random() * 140;
    let uiAccum = 0;

    const resize = () => {
      const mode = liveRef.current.performanceMode;
      const scale =
        mode === 'low' ? 0.65 : mode === 'balanced' ? 0.85 : Math.min(window.devicePixelRatio || 1, 1.75);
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
      const { isPlaying: playing, intensity, reducedMotion: rm } = liveRef.current;

      elapsed += dt * (rm ? 0.42 : playing ? 1.0 : 0.56);
      const sample = audioEngine.sample(dt, intensity, undefined, playing);

      const bands = sample.bands;
      for (let i = 0; i < 16; i++) {
        const idx = Math.min(bands.length - 1, Math.floor((i / 15) * (bands.length - 1)));
        const target = playing ? Math.min(1, (bands[idx] ?? 0) * (0.88 + intensity * 0.36)) : 0.14;
        energy[i] += (target - energy[i]) * Math.min(1, dt * 10);
      }

      uiAccum += dt;
      if (uiAccum >= 0.06) {
        uiAccum = 0;
        setBeatPulse(playing && !rm ? sample.beatPulse * 0.5 + sample.bass * 0.5 : 0);
      }

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uBass, playing ? sample.bass : 0.12);
      gl.uniform1f(uMid, playing ? sample.mid : 0.1);
      gl.uniform1f(uHigh, playing ? sample.high : 0.08);
      gl.uniform1f(uBeat, playing && !rm ? sample.beatPulse : 0);
      gl.uniform1f(uIntensity, intensity);
      gl.uniform1fv(uEnergy, energy);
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

  const prevLine = lyrics?.lines[activeIndex - 1]?.text ?? '';
  const currentLine = lyrics?.lines[activeIndex]?.text ?? '';
  const nextLine = lyrics?.lines[activeIndex + 1]?.text ?? '';
  const currentWords = useMemo(() => (currentLine ? currentLine.split(/\s+/) : []), [currentLine]);
  const pct = durationMs > 0 ? Math.min(100, Math.max(0, (progressMs / durationMs) * 100)) : 0;

  // Precision degree tick marks for the armored astrolabe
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
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full block" />

      {/* Realistic atmospheric Doom apparitions emerging seamlessly from the mist (Left • Center • Right) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <AnimatePresence mode="sync">
          {apparitionIdx === 0 && (
            <motion.div
              key="doom-app-profile"
              initial={{ opacity: 0, x: -36, scale: 1.02 }}
              animate={{ opacity: 0.62 + beatPulse * 0.14, x: 0, scale: 1.06 }}
              exit={{ opacity: 0, x: -20, scale: 1.09 }}
              transition={{ duration: 2.6, ease: [0.22, 1, 0.36, 1] }}
              className="absolute -left-[4vw] bottom-0 h-[86vh] max-h-[820px] w-auto select-none"
              style={{
                mixBlendMode: 'lighten',
                filter: `contrast(1.12) saturate(1.15) drop-shadow(0 0 ${
                  24 + beatPulse * 20
                }px rgba(16,185,129,0.28))`,
              }}
            >
              <img
                src="/images/doom-profile.png"
                alt=""
                draggable={false}
                className="h-full w-auto object-contain object-left-bottom"
              />
            </motion.div>
          )}

          {apparitionIdx === 1 && (
            <motion.div
              key="doom-app-hero"
              initial={{ opacity: 0, y: 20, scale: 1.0 }}
              animate={{ opacity: 0.44 + beatPulse * 0.12, y: 0, scale: 1.05 }}
              exit={{ opacity: 0, y: -14, scale: 1.08 }}
              transition={{ duration: 2.8, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex items-end justify-center select-none"
              style={{
                mixBlendMode: 'screen',
                filter: `contrast(1.08) brightness(0.92) drop-shadow(0 0 ${
                  28 + beatPulse * 22
                }px rgba(16,185,129,0.26))`,
              }}
            >
              <img
                src="/images/doom-hero.png"
                alt=""
                draggable={false}
                className="h-[92vh] w-full max-w-[1600px] object-cover object-top"
              />
            </motion.div>
          )}

          {apparitionIdx === 2 && (
            <motion.div
              key="doom-app-monolith"
              initial={{ opacity: 0, x: 38, scale: 1.0 }}
              animate={{ opacity: 0.58 + beatPulse * 0.14, x: 0, scale: 1.05 }}
              exit={{ opacity: 0, x: 24, scale: 1.08 }}
              transition={{ duration: 2.6, ease: [0.22, 1, 0.36, 1] }}
              className="absolute -right-[2vw] bottom-0 h-[92vh] max-h-[900px] w-auto select-none"
              style={{
                mixBlendMode: 'lighten',
                filter: `contrast(1.16) brightness(0.94) drop-shadow(0 0 ${
                  26 + beatPulse * 22
                }px rgba(16,185,129,0.28))`,
              }}
            >
              <img
                src="/images/doom-monolith.png"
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

      {/* Precision forged-metal Latverian astrolabe behind the lyrics */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-[12vh]">
        <svg
          viewBox="0 0 600 600"
          className="h-[72vmin] w-[72vmin]"
          style={{
            transform: `scale(${1 + beatPulse * 0.022})`,
            transition: 'transform 200ms ease-out',
            filter: `drop-shadow(0 0 ${14 + beatPulse * 14}px rgba(16,185,129,0.22))`,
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

          {/* Outer graduated iron compass ring */}
          <g className={reducedMotion ? '' : 'origin-center animate-[spin_96s_linear_infinite]'}>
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

          {/* Counter-rotating twin bevelled hexagons (armored crest geometry) */}
          <g className={reducedMotion ? '' : 'origin-center animate-[spin_64s_linear_infinite_reverse]'}>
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

          {/* Inner rotating crest arcs */}
          <g className={reducedMotion ? '' : 'origin-center animate-[spin_38s_linear_infinite]'}>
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
              stroke="#84cc16"
              strokeWidth="0.55"
              strokeDasharray="4 22"
              strokeOpacity="0.3"
            />
          </g>
        </svg>
      </div>

      {/* Subtle cinema scanline / brushed-grain finish */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(16,185,129,0.28) 0px, rgba(16,185,129,0.28) 1px, transparent 1px, transparent 4px)',
        }}
      />

      {/* Deep contrast scrim behind the lyric stage */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 40% at 50% 44%, rgba(2,7,5,0.68) 0%, rgba(2,7,5,0.24) 60%, transparent 100%)',
        }}
      />

      {/* Armored visor corner framing with emerald pip accents */}
      <div className="pointer-events-none absolute inset-5 sm:inset-9">
        <div className="absolute left-0 top-0 h-10 w-10 border-l border-t border-emerald-400/40">
          <span className="absolute -left-[2px] -top-[2px] h-1.5 w-1.5 bg-emerald-400/80 shadow-[0_0_8px_#10b981]" />
        </div>
        <div className="absolute right-0 top-0 h-10 w-10 border-r border-t border-emerald-400/40">
          <span className="absolute -right-[2px] -top-[2px] h-1.5 w-1.5 bg-emerald-400/80 shadow-[0_0_8px_#10b981]" />
        </div>
        <div className="absolute bottom-0 left-0 h-10 w-10 border-b border-l border-emerald-400/35" />
        <div className="absolute bottom-0 right-0 h-10 w-10 border-b border-r border-emerald-400/35" />
      </div>

      {/* Centered theatrical lyric stage */}
      <div className="pointer-events-none relative z-10 flex h-full w-full flex-col items-center justify-center px-6 sm:px-14 pb-[10vh] text-center">
        {!track ? null : (
          <>
            {/* Minimal engraved sovereign header above lyric */}
            <div className="mb-7 flex items-center gap-3 text-[10px] font-medium uppercase tracking-[0.42em] text-emerald-300/60">
              <span className="h-px w-8 bg-gradient-to-r from-transparent to-emerald-400/55" />
              <span>Latveria • {track.artist}</span>
              <span className="h-px w-8 bg-gradient-to-l from-transparent to-emerald-400/55" />
            </div>

            {currentLine ? (
              <div className="flex max-w-4xl flex-col items-center gap-5">
                {prevLine && (
                  <p className="font-display text-sm sm:text-lg font-medium tracking-wide text-emerald-100/26 transition-all duration-300">
                    {prevLine}
                  </p>
                )}

                <AnimatePresence mode="wait">
                  <motion.div
                    key={`doom-lyric-${activeIndex}`}
                    initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="flex flex-wrap items-center justify-center gap-x-[0.28em] gap-y-1 font-display text-3xl sm:text-5xl md:text-[3.6rem] font-bold leading-[1.12] tracking-[-0.02em]"
                    style={{
                      textShadow: `0 2px 10px rgba(0,0,0,0.95), 0 0 ${
                        18 + beatPulse * 18
                      }px rgba(16,185,129,${0.46 + beatPulse * 0.24}), 0 0 ${
                        40 + beatPulse * 18
                      }px rgba(132,204,22,0.2)`,
                    }}
                  >
                    {currentWords.map((word, idx) => (
                      <motion.span
                        key={`${activeIndex}-${idx}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.22,
                          delay: Math.min(idx * 0.03, 0.24),
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="bg-gradient-to-b from-white via-emerald-50 to-emerald-300/90 bg-clip-text text-transparent"
                      >
                        {word}
                      </motion.span>
                    ))}
                  </motion.div>
                </AnimatePresence>

                {nextLine && (
                  <p className="font-display text-sm sm:text-lg font-medium tracking-wide text-emerald-100/24 transition-all duration-300">
                    {nextLine}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <p className="bg-gradient-to-b from-white via-emerald-50 to-emerald-300 bg-clip-text font-display text-3xl sm:text-5xl font-bold tracking-tight text-transparent drop-shadow-[0_2px_18px_rgba(16,185,129,0.45)]">
                  {track.title}
                </p>
                <p className="text-xs uppercase tracking-[0.34em] text-emerald-300/65">
                  {track.artist}
                </p>
              </div>
            )}

            {/* Sleek bottom track medallion + armored progress hairline */}
            <div className="mt-12 flex flex-col items-center gap-3">
              <div className="flex items-center gap-3 rounded-full border border-emerald-400/20 bg-[#030a07]/65 px-3.5 py-1.5 backdrop-blur-md shadow-[0_6px_28px_rgba(0,0,0,0.65)]">
                {track.albumArtUrl && (
                  <img
                    src={track.albumArtUrl}
                    alt={track.title}
                    className="h-6 w-6 rounded-full object-cover ring-1 ring-emerald-400/45"
                  />
                )}
                <span className="max-w-[200px] truncate text-[11px] font-semibold tracking-wide text-emerald-50/90">
                  {track.title}
                </span>
                <span className="h-2.5 w-px bg-emerald-400/25" />
                <span className="font-mono text-[10px] tabular-nums text-emerald-300/75">
                  {formatTime(progressMs)} / {formatTime(durationMs)}
                </span>
              </div>
              <div className="h-[2px] w-56 overflow-hidden rounded-full bg-emerald-950/80 ring-1 ring-emerald-400/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-emerald-300 to-lime-300 shadow-[0_0_10px_rgba(16,185,129,0.8)] transition-[width] duration-300 ease-linear"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
