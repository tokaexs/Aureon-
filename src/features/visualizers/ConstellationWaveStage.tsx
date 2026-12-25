import { memo, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useGlyphViewport } from '@/features/lyrics/glyphViewport';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useStageSettings } from '@/hooks/useStageSettings';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { buildLineTimings, LYRIC_LOOKAHEAD_MS, type TimedLine } from '@/utils/lyricTimeline';
import { getLiveProgressMs } from '@/utils/playbackClock';
import { getBeatState, getSongBpm, getTapBeatOverride } from '@/utils/starBeat';

const TAU = Math.PI * 2;
const COUNT = 10;

interface ConstellationShape {
  name: string;
  points: ReadonlyArray<readonly [number, number]>;
  edges: ReadonlyArray<readonly [number, number]>;
}

// 8 iconic, well-spaced star-chart constellation silhouettes (x in [-0.40, 0.40], y in [-0.30, 0.28])
const CONSTELLATION_SHAPES: ReadonlyArray<ConstellationShape> = [
  {
    name: 'orion',
    points: [
      [-0.24, -0.26], [0.22, -0.24], [-0.10, -0.02], [0.0, 0.0], [0.10, 0.02],
      [-0.20, 0.25], [0.22, 0.23], [0.35, -0.10], [-0.36, -0.15], [0.02, 0.14],
    ],
    edges: [[0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6], [5, 6], [1, 7], [0, 8], [3, 9], [9, 5]],
  },
  {
    name: 'cassiopeia',
    points: [
      [-0.38, -0.16], [-0.24, 0.14], [-0.08, -0.10], [0.08, 0.18], [0.24, -0.14],
      [0.38, 0.08], [-0.16, -0.28], [0.18, -0.28], [0.0, 0.04], [-0.30, 0.26],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 6], [6, 2], [2, 7], [7, 4], [1, 8], [8, 3], [1, 9]],
  },
  {
    name: 'cygnus',
    points: [
      [0.0, -0.29], [0.0, -0.04], [0.0, 0.26], [-0.22, -0.08], [-0.38, 0.06],
      [0.22, -0.06], [0.38, 0.08], [-0.12, 0.14], [0.12, 0.14], [0.0, -0.17],
    ],
    edges: [[0, 9], [9, 1], [1, 2], [1, 3], [3, 4], [1, 5], [5, 6], [3, 7], [7, 2], [5, 8], [8, 2], [9, 3], [9, 5]],
  },
  {
    name: 'lyra',
    points: [
      [-0.08, -0.28], [0.08, -0.14], [-0.14, -0.08], [0.18, -0.02], [-0.06, 0.12],
      [0.14, 0.22], [-0.28, 0.08], [0.32, 0.12], [0.0, -0.01], [-0.18, 0.26],
    ],
    edges: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5], [1, 2], [1, 8], [2, 8], [4, 8], [2, 6], [3, 7], [4, 9]],
  },
  {
    name: 'dipper',
    points: [
      [-0.39, -0.14], [-0.25, -0.20], [-0.11, -0.08], [0.03, 0.0], [0.01, 0.21],
      [0.21, 0.24], [0.25, 0.01], [0.36, -0.22], [-0.18, 0.12], [0.14, -0.14],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3], [6, 7], [2, 8], [8, 4], [3, 9], [9, 6]],
  },
  {
    name: 'scorpius',
    points: [
      [-0.36, -0.20], [-0.24, -0.08], [-0.32, 0.08], [-0.10, -0.02], [0.04, 0.04],
      [0.12, 0.18], [0.24, 0.26], [0.36, 0.18], [0.34, 0.02], [0.22, -0.04],
    ],
    edges: [[0, 1], [2, 1], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [4, 9], [3, 5]],
  },
  {
    name: 'corona',
    points: [
      [-0.38, -0.04], [-0.28, 0.14], [-0.12, 0.24], [0.08, 0.24], [0.26, 0.14],
      [0.38, -0.04], [-0.20, -0.14], [0.0, -0.22], [0.20, -0.14], [0.0, 0.04],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 6], [6, 7], [7, 8], [8, 5], [6, 9], [8, 9], [2, 9], [3, 9]],
  },
  {
    name: 'draco',
    points: [
      [-0.38, 0.20], [-0.24, 0.24], [-0.10, 0.10], [-0.20, -0.08], [-0.02, -0.20],
      [0.14, -0.08], [0.22, 0.10], [0.36, 0.04], [0.34, -0.16], [0.18, -0.24],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 5], [5, 8]],
  },
];

interface BgStar {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  driftScale: number;
}

const BG_STARS: ReadonlyArray<BgStar> = Array.from({ length: 32 }, (_, i) => {
  const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
  const s3 = Math.sin(i * 419.2 + 371.9) * 43758.5453;
  return {
    x: s1 - Math.floor(s1),
    y: s2 - Math.floor(s2),
    r: 0.9 + (s3 - Math.floor(s3)) * 1.45,
    phase: i * 1.37,
    speed: 0.8 + (i % 5) * 0.28,
    driftScale: 8 + (i % 4) * 5,
  };
});

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const CONNECTOR_STOPWORDS = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'by', 'is', 'am', 'are', 'be',
  'was', 'were', 'it', 'i', 'me', 'my', 'we', 'us', 'you', 'your', 'he', 'she',
  'or', 'and', 'but', 'for', 'so', 'no', 'if', 'as', 'up', 'do', 'go',
]);

interface TimedConstellationWord {
  text: string;
  start: number;
  end: number;
  lineStartMs: number;
  phraseId: number;
  shapeIdx: number;
  localIdx: number;
  isHero: boolean;
  wx: number;
  wy: number;
  flipX: number;
  baseRot: number;
}

interface GhostNode {
  x: number;
  y: number;
  r: number;
}

interface GhostPhrase {
  nodes: GhostNode[];
  edges: Array<[number, number]>;
  age: number;
  cx: number;
  cy: number;
}

type RgbNorm = [number, number, number];

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function countLetters(text: string): number {
  return Array.from(text.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

function hexToRgbNorm(hex: string, fallback: RgbNorm): RgbNorm {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return fallback;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return fallback;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function transformShapePoint(
  px: number,
  py: number,
  flipX: number,
  rot: number
): [number, number] {
  const fx = px * flipX;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [fx * c - py * s, fx * s + py * c];
}

function timeWords(lines: TimedLine[], trackSeed: number): TimedConstellationWord[] {
  const out: TimedConstellationWord[] = [];
  let phraseId = 0;
  let linesInPhrase = 0;
  let localCount = 0;
  let prevLineEndMs = -1;
  let prevShapeIdx = -1;
  let curShapeIdx = trackSeed % CONSTELLATION_SHAPES.length;
  let curFlipX = trackSeed % 2 === 0 ? 1 : -1;
  let curRot = ((trackSeed % 9) - 4) * 0.032;

  const startNewPhrase = () => {
    phraseId += 1;
    linesInPhrase = 0;
    localCount = 0;
    let nextShape = (trackSeed + phraseId * 7) % CONSTELLATION_SHAPES.length;
    if (nextShape === prevShapeIdx) {
      nextShape = (nextShape + 1) % CONSTELLATION_SHAPES.length;
    }
    prevShapeIdx = nextShape;
    curShapeIdx = nextShape;
    curFlipX = ((trackSeed + phraseId * 3) & 1) === 0 ? 1 : -1;
    curRot = (((trackSeed + phraseId * 5) % 9) - 4) * 0.032;
  };

  prevShapeIdx = curShapeIdx;

  for (const line of lines) {
    if (line.words.length === 0) continue;

    if (
      localCount > 0 &&
      (localCount + line.words.length > COUNT ||
        linesInPhrase >= 2 ||
        (prevLineEndMs >= 0 && line.startMs - prevLineEndMs > 1600))
    ) {
      startNewPhrase();
    }

    const weights = line.words.map(
      (text) => Math.max(2, countLetters(text)) + (/[,.;:!?…।॥]$/u.test(text) ? 2 : 0)
    );
    const total = Math.max(1, weights.reduce((a, b) => a + b, 0));
    let elapsed = 0;

    line.words.forEach((text, wi) => {
      if (localCount >= COUNT) {
        startNewPhrase();
      }
      const start = line.startMs + (line.durationMs * elapsed) / total;
      elapsed += weights[wi];
      const end = line.startMs + (line.durationMs * elapsed) / total;
      const letters = countLetters(text);
      const lowerClean = text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
      const isLast = wi === line.words.length - 1;
      const isHero =
        isLast ||
        (letters >= 5 && !CONNECTOR_STOPWORDS.has(lowerClean)) ||
        (/[^\x20-\x7E]/.test(text) && letters >= 3);

      const shape = CONSTELLATION_SHAPES[curShapeIdx];
      const rawPt = shape.points[localCount % shape.points.length];
      const [wx, wy] = transformShapePoint(rawPt[0], rawPt[1], curFlipX, curRot);

      out.push({
        text,
        start,
        end,
        lineStartMs: line.startMs,
        phraseId,
        shapeIdx: curShapeIdx,
        localIdx: localCount,
        isHero,
        wx,
        wy,
        flipX: curFlipX,
        baseRot: curRot,
      });
      localCount += 1;
    });

    linesInPhrase += 1;
    prevLineEndMs = line.endMs;
  }

  return out;
}

function sizeCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, cap: number) {
  const ratio = Math.min(window.devicePixelRatio || 1, cap);
  const w = Math.max(1, canvas.clientWidth);
  const h = Math.max(1, canvas.clientHeight);
  canvas.width = Math.max(1, Math.round(w * ratio));
  canvas.height = Math.max(1, Math.round(h * ratio));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { w, h };
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = (i * TAU) / 8;
    const px = x + Math.cos(ang) * r;
    const py = y + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

function buildGlassWaterFragSrc(quality: 'high' | 'balanced' | 'low'): string {
  const taps = quality === 'high' ? 9 : quality === 'balanced' ? 5 : 1;
  return `
precision highp float;
varying vec2 vUv;

uniform sampler2D uTexPrev;
uniform sampler2D uTexCurr;
uniform float uHasPrev;
uniform float uHasCurr;
uniform float uPrevAspect;
uniform float uCurrAspect;
uniform float uMix;

uniform vec2 uRes;
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeat;
uniform float uDownbeat;
uniform float uReducedMotion;

uniform vec2 uReticlePos;
uniform float uVocalActive;
uniform vec2 uFlowOffset;
uniform float uFlowPhase;

uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;

vec2 coverFit(vec2 uv, float viewAspect, float texAspect, float zoom) {
  vec2 c = (uv - 0.5) / max(zoom, 0.01);
  if (viewAspect > texAspect) {
    c.y *= texAspect / viewAspect;
  } else {
    c.x *= viewAspect / texAspect;
  }
  return clamp(c + 0.5, 0.002, 0.998);
}

// Smooth organic flowing liquid-glass height field drifting here & there (no concentric ripples)
float glassFlowHeight(vec2 p, float t, vec2 drift) {
  float motion = 1.0 - uReducedMotion;
  vec2 q = p + drift * 0.55;
  // Gentle domain warp so currents bend smoothly like molten glass sheets
  vec2 warp = vec2(
    sin(q.y * 2.3 + t * 0.36 + drift.x * 0.8),
    cos(q.x * 2.1 - t * 0.31 + drift.y * 0.8)
  ) * 0.24;
  vec2 w = q + warp;

  float h = 0.0;
  h += sin(w.x * 2.8 + w.y * 1.6 + t * 0.48) * 0.34;
  h += sin(w.x * -2.2 + w.y * 3.1 - t * 0.41) * (0.28 + uMid * 0.12);
  h += cos(w.x * 1.4 - w.y * 2.5 + t * 0.29 + uFlowPhase * 0.22) * (0.24 + uBass * 0.10);
  h += sin((w.x + w.y) * 3.9 - t * 0.56) * 0.14;
  return h * motion;
}

vec3 sampleFallback(vec2 uv, vec2 p, float t) {
  vec3 voidCol = vec3(0.032, 0.038, 0.068);
  vec2 d = uFlowOffset * 0.18;
  vec2 c1 = vec2(-0.34 + sin(t * 0.17 + d.x) * 0.16, 0.16 + cos(t * 0.13 + d.y) * 0.10);
  vec2 c2 = vec2(0.36 + cos(t * 0.14 - d.y) * 0.15, -0.18 + sin(t * 0.11 + d.x) * 0.11);
  vec2 c3 = vec2(sin(t * 0.12) * 0.18, cos(t * 0.15) * 0.12);
  float g1 = exp(-dot(p - c1, p - c1) * 1.7);
  float g2 = exp(-dot(p - c2, p - c2) * 1.65);
  float g3 = exp(-dot(p - c3, p - c3) * 2.2);

  // Flowing liquid-silk glass currents for no-artwork state (zero concentric rings)
  vec2 fp = p + uFlowOffset * 0.28;
  float s1 = sin(fp.x * 3.4 + fp.y * 2.2 + t * 0.42);
  float s2 = sin(fp.x * -2.7 + fp.y * 3.8 - t * 0.35 + s1 * 0.8);
  float silk = pow(max(0.0001, s1 * 0.5 + s2 * 0.5), 2.2);
  float ribbon1 = (fp.y + sin(fp.x * 1.9 + t * 0.31) * 0.14 + cos(fp.x * 1.1 - t * 0.19) * 0.08) * 3.8;
  float ribbon2 = (fp.y - 0.12 + cos(fp.x * 2.3 - t * 0.27) * 0.12) * 4.4;
  float veil = exp(-(ribbon1 * ribbon1)) * 0.65 + exp(-(ribbon2 * ribbon2)) * 0.45;

  vec3 col = voidCol;
  col += uPrimary * g1 * (0.50 + uBass * 0.14);
  col += uSecondary * g2 * (0.46 + uMid * 0.13);
  col += uAccent * g3 * (0.28 + uBeat * 0.10);
  col += mix(uPrimary, vec3(0.92, 0.95, 1.0), 0.45) * silk * (0.16 + uHigh * 0.08);
  col += mix(uSecondary, uAccent, 0.38) * veil * (0.12 + uDownbeat * 0.06);
  return col;
}

vec3 sampleArtSingle(vec2 baseUv, float viewAspect, vec2 offset, vec2 p, float t) {
  float zoom = 1.09 + uBass * 0.022 + uBeat * 0.012;
  vec3 currCol = uHasCurr > 0.5
    ? texture2D(uTexCurr, coverFit(baseUv + offset, viewAspect, uCurrAspect, zoom)).rgb
    : sampleFallback(baseUv + offset, p + offset, t);
  if (uMix >= 0.999) return currCol;
  vec3 prevCol = uHasPrev > 0.5
    ? texture2D(uTexPrev, coverFit(baseUv + offset, viewAspect, uPrevAspect, zoom)).rgb
    : sampleFallback(baseUv + offset, p + offset, t);
  return mix(prevCol, currCol, uMix);
}

vec3 sampleGlassArt(vec2 baseUv, float viewAspect, vec2 refrOffset, vec2 p, float t, float disp) {
  float blurR = 0.0085 + uBeat * 0.002;
  ${
    taps === 1
      ? `
  return sampleArtSingle(baseUv, viewAspect, refrOffset, p, t);
  `
      : taps === 5
        ? `
  vec3 sum = sampleArtSingle(baseUv, viewAspect, refrOffset, p, t) * 0.36;
  vec2 cR = refrOffset + vec2(disp, 0.0);
  vec2 cB = refrOffset - vec2(disp, 0.0);
  sum.r += sampleArtSingle(baseUv, viewAspect, cR + vec2(blurR, 0.0), p, t).r * 0.16;
  sum.g += sampleArtSingle(baseUv, viewAspect, refrOffset + vec2(blurR, 0.0), p, t).g * 0.16;
  sum.b += sampleArtSingle(baseUv, viewAspect, cB + vec2(blurR, 0.0), p, t).b * 0.16;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset + vec2(-blurR, 0.0), p, t) * 0.16;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset + vec2(0.0, blurR), p, t) * 0.16;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset + vec2(0.0, -blurR), p, t) * 0.16;
  return sum;
  `
        : `
  vec2 d1 = vec2(blurR, 0.0);
  vec2 d2 = vec2(0.0, blurR);
  vec2 d3 = vec2(blurR * 0.72, blurR * 0.72);
  vec2 d4 = vec2(-blurR * 0.72, blurR * 0.72);
  vec3 sum = vec3(0.0);
  // Subtle chromatic dispersion through wet curved glass
  sum.r += sampleArtSingle(baseUv, viewAspect, refrOffset + vec2(disp, disp * 0.35), p, t).r * 0.24;
  sum.g += sampleArtSingle(baseUv, viewAspect, refrOffset, p, t).g * 0.24;
  sum.b += sampleArtSingle(baseUv, viewAspect, refrOffset - vec2(disp, disp * 0.35), p, t).b * 0.24;

  sum += sampleArtSingle(baseUv, viewAspect, refrOffset + d1, p, t) * 0.11;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset - d1, p, t) * 0.11;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset + d2, p, t) * 0.11;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset - d2, p, t) * 0.11;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset + d3, p, t) * 0.08;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset - d3, p, t) * 0.08;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset + d4, p, t) * 0.08;
  sum += sampleArtSingle(baseUv, viewAspect, refrOffset - d4, p, t) * 0.08;
  return sum;
  `
  }
}

void main() {
  vec2 uv = vUv;
  float viewAspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * viewAspect, uv.y - 0.5);
  float t = uTime;

  // Finite-difference flowing glass surface normal for silky, liquid-sheet refraction
  float eps = 0.016;
  float h0 = glassFlowHeight(p, t, uFlowOffset);
  float hx = glassFlowHeight(p + vec2(eps, 0.0), t, uFlowOffset);
  float hy = glassFlowHeight(p + vec2(0.0, eps), t, uFlowOffset);
  vec2 grad = vec2(hx - h0, hy - h0) / eps;

  float refrAmp = (0.018 + uBass * 0.010 + uMid * 0.008) * (1.0 - uReducedMotion);
  vec2 refrOffset = grad * refrAmp * 0.28;
  float disp = (0.0018 + uBass * 0.0016 + uMid * 0.0012) * (1.0 - uReducedMotion);

  vec3 art = sampleGlassArt(uv, viewAspect, refrOffset, p, t, disp);

  // Subtle dark glassy grading so even bright album covers (e.g. white covers) keep constellations ultra crisp
  float luma = dot(art, vec3(0.2126, 0.7152, 0.0722));
  float brightDamp = mix(1.0, 0.62, smoothstep(0.42, 0.92, luma));
  vec3 graded = art * (0.76 + uBass * 0.08) * brightDamp;
  graded = mix(graded, pow(max(graded, vec3(0.0001)), vec3(1.12)), 0.35);

  // Specular wet-glass highlights gliding organically across the flowing sheet
  vec3 normal = normalize(vec3(-grad * 0.42, 1.0));
  vec3 lightDir = normalize(vec3(-0.35 + sin(t * 0.19 + uFlowOffset.x * 0.3) * 0.25, 0.42 + cos(t * 0.15) * 0.15, 1.0));
  vec3 lightDir2 = normalize(vec3(0.46 + cos(t * 0.16 - uFlowOffset.y * 0.3) * 0.22, -0.28, 0.9));
  float spec1 = pow(max(0.0001, dot(normal, lightDir)), 24.0);
  float spec2 = pow(max(0.0001, dot(normal, lightDir2)), 18.0);

  // Soft liquid-silk caustic veil drifting smoothly with the flow field
  vec2 fp = p + uFlowOffset * 0.25;
  float cWave1 = sin(fp.x * 4.2 + fp.y * 2.4 + t * 0.45 + h0 * 1.4);
  float cWave2 = sin(fp.x * -3.5 + fp.y * 4.6 - t * 0.38 - h0 * 1.2);
  float caustic = pow(max(0.0001, cWave1 * 0.5 + cWave2 * 0.5), 2.8) * (1.0 - uReducedMotion);

  vec3 pearlTint = mix(vec3(0.95, 0.94, 0.92), uAccent, 0.2);
  vec3 col = graded;
  col += pearlTint * (spec1 * 0.24 + spec2 * 0.12) * (0.55 + uHigh * 0.48 + uDownbeat * 0.30);
  col += pearlTint * caustic * (0.09 + uHigh * 0.06 + uMid * 0.05);

  // Two slow counter-drifting translucent glass-sheen veils flowing across the surface
  float band1Coord = (p.x * 0.58 + p.y * 0.80 - sin(t * 0.14 + uFlowOffset.x * 0.25) * 0.48) * 2.7;
  float band2Coord = (p.x * -0.44 + p.y * 0.86 - cos(t * 0.11 - uFlowOffset.y * 0.25) * 0.46) * 3.1;
  float sheen1 = exp(-(band1Coord * band1Coord));
  float sheen2 = exp(-(band2Coord * band2Coord));
  col += mix(vec3(1.0), uPrimary, 0.22) * sheen1 * 0.06;
  col += mix(vec3(1.0), uSecondary, 0.25) * sheen2 * 0.045;

  // Soft dark readability pocket around active reticle & center constellation
  vec2 retP = vec2((uReticlePos.x - 0.5) * viewAspect, (1.0 - uReticlePos.y) - 0.5);
  float retDist = length((p - retP) * vec2(0.82, 1.25));
  float retPocket = exp(-retDist * retDist * 4.2) * uVocalActive;
  col *= (1.0 - retPocket * 0.34);

  // Moody obsidian charcoal vignette framing the glass edge
  float vig = 1.0 - smoothstep(0.28, 1.08, length(p * vec2(0.76, 1.0)));
  col = mix(vec3(0.02, 0.02, 0.028), col, 0.50 + 0.50 * vig);

  // Soft glass inner rim light reacting subtly to bass/downbeat
  float edgeX = min(uv.x, 1.0 - uv.x);
  float edgeY = min(uv.y, 1.0 - uv.y);
  float edgeMin = min(edgeX, edgeY);
  float glassRim = exp(-edgeMin * 38.0) * (0.08 + uBass * 0.06 + uDownbeat * 0.06);
  col += pearlTint * glassRim;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
}

interface GlassWaterUniforms {
  texMix: number;
  time: number;
  bass: number;
  mid: number;
  high: number;
  beat: number;
  downbeat: number;
  reducedMotion: number;
  reticleX: number;
  reticleY: number;
  vocalActive: number;
  flowOffsetX: number;
  flowOffsetY: number;
  flowPhase: number;
  primary: RgbNorm;
  secondary: RgbNorm;
  accent: RgbNorm;
}

interface GlassWaterPipeline {
  resize: () => void;
  getAspect: () => number;
  uploadArtwork: (url: string) => void;
  render: (u: GlassWaterUniforms) => boolean;
}

export const ConstellationWaveStage = memo(function ConstellationWaveStage() {
  const backdropRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<HTMLCanvasElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const labelWordIdxRef = useRef<Int32Array>(new Int32Array(COUNT).fill(-1));
  const glPipelineRef = useRef<GlassWaterPipeline | null>(null);
  const texMixRef = useRef(1);

  const viewport = useGlyphViewport();
  const { lyrics, seekToLine } = useSyncedLyricIndex();
  const track = useCleflyricStore((s) => s.playback.track);
  const duration = track?.durationMs ?? 0;
  const albumArtUrl = track?.albumArtUrl || '';
  const palettePrimary = useCleflyricStore((s) => s.palette.primary);
  const paletteSecondary = useCleflyricStore((s) => s.palette.secondary);
  const paletteAccent = useCleflyricStore((s) => s.palette.accent);
  const {
    performanceMode,
    dprCap,
    effectiveIntensity,
    beatSync,
    lyricOffsetMs,
    isVisible,
  } = useStageSettings();

  const trackSeed = useMemo(() => hashString(track?.id || 'cleflyric'), [track?.id]);
  const words = useMemo(
    () => timeWords(buildLineTimings(lyrics?.lines ?? [], Boolean(lyrics?.isSynced), duration), trackSeed),
    [lyrics, duration, trackSeed]
  );

  const seekRef = useRef(seekToLine);
  seekRef.current = seekToLine;
  const wordsRef = useRef(words);
  wordsRef.current = words;
  const albumArtUrlRef = useRef(albumArtUrl);
  albumArtUrlRef.current = albumArtUrl;
  const liveConfigRef = useRef({
    beatSync,
    effectiveIntensity,
    lyricOffsetMs,
    isSynced: Boolean(lyrics?.isSynced),
  });
  liveConfigRef.current = {
    beatSync,
    effectiveIntensity,
    lyricOffsetMs,
    isSynced: Boolean(lyrics?.isSynced),
  };
  const paletteRef = useRef({
    primary: hexToRgbNorm(palettePrimary, [0.46, 0.36, 0.84]),
    secondary: hexToRgbNorm(paletteSecondary, [0.18, 0.42, 0.72]),
    accent: hexToRgbNorm(paletteAccent, [0.92, 0.88, 0.82]),
  });
  paletteRef.current = {
    primary: hexToRgbNorm(palettePrimary, [0.46, 0.36, 0.84]),
    secondary: hexToRgbNorm(paletteSecondary, [0.18, 0.42, 0.72]),
    accent: hexToRgbNorm(paletteAccent, [0.92, 0.88, 0.82]),
  };

  // Trigger texture reload without tearing down the WebGL context
  useEffect(() => {
    glPipelineRef.current?.uploadArtwork(albumArtUrl);
  }, [albumArtUrl]);

  // Isolated WebGL glassy-water backdrop effect (gracefully degrades to CSS fallback on failure)
  useEffect(() => {
    const canvas = backdropRef.current;
    if (!canvas || !isVisible) return;

    canvas.style.opacity = '0';

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', {
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      console.error('[ConstellationWaveStage] WebGL context creation failed:', err);
      gl = null;
    }

    if (!gl) {
      console.warn('[ConstellationWaveStage] WebGL unavailable; using CSS glassy-water fallback.');
      return;
    }

    const quality = performanceMode === 'low' ? 'low' : performanceMode === 'balanced' ? 'balanced' : 'high';
    const compile = (type: number, src: string, label: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error(`[ConstellationWaveStage] ${label} shader compile failed:`, gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC, 'vertex');
    const fs = compile(gl.FRAGMENT_SHADER, buildGlassWaterFragSrc(quality), 'fragment');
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
      console.error('[ConstellationWaveStage] Shader program link failed:', gl.getProgramInfoLog(prog));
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

    const makeEmptyTex = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([10, 10, 16, 255])
      );
      return tex;
    };

    let texPrev = makeEmptyTex();
    let texCurr = makeEmptyTex();
    let hasPrev = 0;
    let hasCurr = 0;
    let prevAspect = 1;
    let currAspect = 1;
    let reqToken = 0;
    let disposed = false;
    let contextLost = false;
    let revealed = false;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      canvas.style.opacity = '0';
      revealed = false;
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    const uploadArtwork = async (url: string) => {
      const token = ++reqToken;
      if (!url) {
        hasPrev = hasCurr;
        prevAspect = currAspect;
        hasCurr = 0;
        texMixRef.current = 0;
        return;
      }

      let img: HTMLImageElement | null = null;
      try {
        img = await loadImage(url);
      } catch {
        const api = getElectronAPI();
        if (api?.system?.fetchImageDataUrl) {
          try {
            const res = await api.system.fetchImageDataUrl(url);
            if (res.ok && res.dataUrl) {
              img = await loadImage(res.dataUrl);
            }
          } catch {
            img = null;
          }
        }
      }
      if (disposed || contextLost || token !== reqToken) return;

      if (!img) {
        hasPrev = hasCurr;
        prevAspect = currAspect;
        hasCurr = 0;
        texMixRef.current = 0;
        return;
      }

      const recycled = texPrev;
      texPrev = texCurr;
      hasPrev = hasCurr;
      prevAspect = currAspect;

      texCurr = recycled;
      gl.bindTexture(gl.TEXTURE_2D, texCurr);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        hasCurr = 1;
        currAspect = (img.naturalWidth || img.width || 1) / Math.max(1, img.naturalHeight || img.height || 1);
        texMixRef.current = 0;
      } catch {
        hasCurr = 0;
        texMixRef.current = 0;
      }
    };

    const uTexPrev = gl.getUniformLocation(prog, 'uTexPrev');
    const uTexCurr = gl.getUniformLocation(prog, 'uTexCurr');
    const uHasPrev = gl.getUniformLocation(prog, 'uHasPrev');
    const uHasCurr = gl.getUniformLocation(prog, 'uHasCurr');
    const uPrevAspect = gl.getUniformLocation(prog, 'uPrevAspect');
    const uCurrAspect = gl.getUniformLocation(prog, 'uCurrAspect');
    const uMix = gl.getUniformLocation(prog, 'uMix');
    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uBass = gl.getUniformLocation(prog, 'uBass');
    const uMid = gl.getUniformLocation(prog, 'uMid');
    const uHigh = gl.getUniformLocation(prog, 'uHigh');
    const uBeat = gl.getUniformLocation(prog, 'uBeat');
    const uDownbeat = gl.getUniformLocation(prog, 'uDownbeat');
    const uReducedMotion = gl.getUniformLocation(prog, 'uReducedMotion');
    const uReticlePos = gl.getUniformLocation(prog, 'uReticlePos');
    const uVocalActive = gl.getUniformLocation(prog, 'uVocalActive');
    const uFlowOffset = gl.getUniformLocation(prog, 'uFlowOffset');
    const uFlowPhase = gl.getUniformLocation(prog, 'uFlowPhase');
    const uPrimary = gl.getUniformLocation(prog, 'uPrimary');
    const uSecondary = gl.getUniformLocation(prog, 'uSecondary');
    const uAccent = gl.getUniformLocation(prog, 'uAccent');

    gl.uniform1i(uTexPrev, 0);
    gl.uniform1i(uTexCurr, 1);

    const resizeGL = () => {
      if (disposed || contextLost) return;
      const ratio = Math.min(window.devicePixelRatio || 1, dprCap);
      const glScale =
        performanceMode === 'low'
          ? 0.65
          : performanceMode === 'balanced'
            ? Math.min(ratio, 1.1)
            : Math.min(ratio, 1.4);
      const w = Math.max(1, Math.round(canvas.clientWidth * glScale));
      const h = Math.max(1, Math.round(canvas.clientHeight * glScale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    resizeGL();

    const pipeline: GlassWaterPipeline = {
      resize: resizeGL,
      getAspect: () => canvas.width / Math.max(1, canvas.height),
      uploadArtwork: (url: string) => {
        void uploadArtwork(url);
      },
      render: (u: GlassWaterUniforms) => {
        if (disposed || contextLost) return false;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texPrev);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texCurr);

        gl.uniform1f(uHasPrev, hasPrev);
        gl.uniform1f(uHasCurr, hasCurr);
        gl.uniform1f(uPrevAspect, prevAspect);
        gl.uniform1f(uCurrAspect, currAspect);
        gl.uniform1f(uMix, u.texMix);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform1f(uTime, u.time);
        gl.uniform1f(uBass, u.bass);
        gl.uniform1f(uMid, u.mid);
        gl.uniform1f(uHigh, u.high);
        gl.uniform1f(uBeat, u.beat);
        gl.uniform1f(uDownbeat, u.downbeat);
        gl.uniform1f(uReducedMotion, u.reducedMotion);
        gl.uniform2f(uReticlePos, u.reticleX, u.reticleY);
        gl.uniform1f(uVocalActive, u.vocalActive);
        gl.uniform2f(uFlowOffset, u.flowOffsetX, u.flowOffsetY);
        gl.uniform1f(uFlowPhase, u.flowPhase);
        gl.uniform3f(uPrimary, u.primary[0], u.primary[1], u.primary[2]);
        gl.uniform3f(uSecondary, u.secondary[0], u.secondary[1], u.secondary[2]);
        gl.uniform3f(uAccent, u.accent[0], u.accent[1], u.accent[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        if (!revealed) {
          revealed = true;
          canvas.style.opacity = '1';
        }
        return true;
      },
    };

    glPipelineRef.current = pipeline;
    if (albumArtUrlRef.current) {
      void uploadArtwork(albumArtUrlRef.current);
    }

    return () => {
      disposed = true;
      if (glPipelineRef.current === pipeline) glPipelineRef.current = null;
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      if (!contextLost) {
        gl.deleteTexture(texPrev);
        gl.deleteTexture(texCurr);
        gl.deleteBuffer(buf);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        gl.deleteProgram(prog);
      }
    };
  }, [performanceMode, dprCap, isVisible]);

  // Independent Canvas 2D constellation + master rAF loop (always runs even without WebGL)
  useEffect(() => {
    const backdrop = backdropRef.current;
    const graph = chartRef.current;
    if (!isVisible) return;

    const ink = graph?.getContext('2d') ?? null;
    const labelButtons = Array.from(labelsRef.current?.children ?? []) as HTMLButtonElement[];
    labelWordIdxRef.current.fill(-1);

    // Declare all mutable animation state BEFORE resize() to avoid TDZ ReferenceError
    const curPrimary: RgbNorm = [...paletteRef.current.primary];
    const curSecondary: RgbNorm = [...paletteRef.current.secondary];
    const curAccent: RgbNorm = [...paletteRef.current.accent];

    let disposed = false;
    let lastWord = -2;
    let lastPhraseId = -1;
    let targetX = 0;
    let targetY = 0;
    let targetVx = 0;
    let targetVy = 0;
    let reticleReady = false;
    let reticleNormX = 0.5;
    let reticleNormY = 0.5;
    let lineDrawProgress = 1;
    let waterTime = 4.2;
    let flowPhase = 0;
    let flowOffsetX = 0;
    let flowOffsetY = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothHigh = 0;
    let smoothBeat = 0;
    let smoothDownbeat = 0;
    let smoothVocal = 0;
    let ghostPhrase: GhostPhrase | null = null;
    let prevScreenNodes: GhostNode[] = [];
    let prevScreenEdges: Array<[number, number]> = [];
    let prevCentroidX = 0;
    let prevCentroidY = 0;
    let ambientCycle = 0;
    let rafId = 0;
    let previous = 0;
    let area = { w: 0, h: 0 };

    const resize = () => {
      glPipelineRef.current?.resize();
      if (graph && ink) area = sizeCanvas(graph, ink, dprCap);
      lastWord = -2;
    };
    const observer = new ResizeObserver(resize);
    if (backdrop) observer.observe(backdrop);
    if (graph) observer.observe(graph);
    resize();

    const low = performanceMode === 'low';
    const bgStarCount = low ? 12 : BG_STARS.length;

    const paint = (now: number) => {
      rafId = 0;
      if (document.hidden || disposed) return;
      rafId = requestAnimationFrame(paint);

      const { beatSync: syncOn, effectiveIntensity: intensity, lyricOffsetMs: offsetMs, isSynced } =
        liveConfigRef.current;
      const still = intensity === 0;
      const maxInterval = 1000 / (still ? 20 : low ? 30 : performanceMode === 'balanced' ? 48 : 60);

      if (previous && now - previous < maxInterval - 1) return;
      const dt = previous ? Math.min(0.05, Math.max(0.001, (now - previous) / 1000)) : 0.016;
      previous = now;

      const { playback, vibe } = useCleflyricStore.getState();
      const playing = playback.isPlaying;
      const trackId = playback.track?.id;
      const audio =
        syncOn && !still && playing ? audioEngine.sample(dt, vibe.energy, trackId, playing) : null;
      const tapOverride = syncOn && !still ? getTapBeatOverride(trackId) : null;
      const bpm = tapOverride?.bpm ?? getSongBpm(vibe.energy, trackId);
      const starBeat =
        syncOn && !still
          ? getBeatState(getLiveProgressMs(), bpm, playing, tapOverride?.phaseAnchorMs ?? 0)
          : null;

      const reactive = syncOn && !still && playing;
      const intensityScale = still ? 0 : Math.min(1.5, Math.max(0.25, intensity));

      const rawBass = reactive && audio ? audio.bass * intensityScale : 0;
      const rawMid = reactive && audio ? audio.mid * intensityScale : 0;
      const rawHigh = reactive && audio ? audio.high * intensityScale : 0;
      const rawBeat = reactive
        ? Math.max(
            audio ? audio.beatPulse : 0,
            starBeat ? starBeat.beatPulse * (starBeat.isBarDownbeat ? 1.0 : 0.8) : 0
          ) * intensityScale
        : 0;
      const rawDownbeat = reactive && (audio?.isBarDownbeat || starBeat?.isBarDownbeat) ? rawBeat : 0;

      smoothBass += (rawBass - smoothBass) * (1 - Math.exp(-dt * (rawBass > smoothBass ? 14 : 5.5)));
      smoothMid += (rawMid - smoothMid) * (1 - Math.exp(-dt * 7.5));
      smoothHigh += (rawHigh - smoothHigh) * (1 - Math.exp(-dt * (rawHigh > smoothHigh ? 14 : 6.5)));
      smoothBeat += (rawBeat - smoothBeat) * (1 - Math.exp(-dt * (rawBeat > smoothBeat ? 20 : 6.5)));
      smoothDownbeat +=
        (rawDownbeat - smoothDownbeat) * (1 - Math.exp(-dt * (rawDownbeat > smoothDownbeat ? 18 : 4.5)));

      // Smooth flowing glass drift ("here and there") — no concentric ripples
      if (!still) {
        const flowSpeed = playing ? 0.85 + smoothBass * 0.45 + smoothMid * 0.25 : 0.42;
        waterTime += dt * flowSpeed;
        flowPhase += dt * (playing ? 1.0 + smoothBass * 0.35 + smoothMid * 0.2 : 0.45);
        flowOffsetX += Math.cos(flowPhase * 0.21) * dt * (0.28 + smoothMid * 0.14);
        flowOffsetY += Math.sin(flowPhase * 0.17 + 0.8) * dt * (0.22 + smoothBass * 0.10);
        ambientCycle += dt / 7.2;
      }
      if (texMixRef.current < 1) {
        texMixRef.current = Math.min(1, texMixRef.current + dt / 0.7);
      }

      // Smooth palette color lerp
      const ck = 1 - Math.exp(-dt * 4.5);
      const tgtP = paletteRef.current.primary;
      const tgtS = paletteRef.current.secondary;
      const tgtA = paletteRef.current.accent;
      for (let i = 0; i < 3; i++) {
        curPrimary[i] += (tgtP[i] - curPrimary[i]) * ck;
        curSecondary[i] += (tgtS[i] - curSecondary[i]) * ck;
        curAccent[i] += (tgtA[i] - curAccent[i]) * ck;
      }

      // Shared celestial breathing & sway reacting smoothly to the song & beats
      const breathScale = still ? 1 : 1 + smoothBass * 0.042 + smoothBeat * 0.028;
      const swayAngle = still
        ? 0
        : Math.sin(flowPhase * 0.35) * 0.032 + smoothMid * 0.018 * Math.cos(flowPhase * 0.6);
      const energyFloat = still ? 0 : 4.5 + Math.min(1, vibe.energy) * 3.5 + smoothMid * 4.0;
      const highShimmer = still ? 0 : smoothHigh * 0.35 + smoothDownbeat * 0.28;

      // ==================== LAYER 2: CONSTELLATION SHAPES & RETICLE ====================
      const list = wordsRef.current;
      let ms = getLiveProgressMs() + offsetMs + LYRIC_LOOKAHEAD_MS;
      if (!isSynced && list.length > 0) {
        const span = Math.max(1, list[list.length - 1].end);
        ms = ((ms % span) + span) % span;
      }

      let lo = 0;
      let hi = list.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (list[mid].start <= ms) lo = mid + 1;
        else hi = mid;
      }
      const active = lo - 1;
      const word = active >= 0 ? list[active] : undefined;
      const fade = word ? clamp01(1 - (ms - word.end) / 1100) : 0;
      const vocalTarget = word && fade > 0.04 ? 1 : 0;
      smoothVocal += (vocalTarget - smoothVocal) * (1 - Math.exp(-dt * 3.8));

      if (ink && area.w > 0 && area.h > 0) {
        ink.clearRect(0, 0, area.w, area.h);

        // 1) Delicate background micro-starfield drifting softly with the glass flow
        ink.save();
        for (let i = 0; i < bgStarCount; i++) {
          const st = BG_STARS[i];
          const sx =
            ((st.x * area.w + (still ? 0 : Math.sin(flowPhase * 0.14 + st.phase) * st.driftScale)) % area.w +
              area.w) %
            area.w;
          const sy =
            ((st.y * area.h + (still ? 0 : Math.cos(flowPhase * 0.11 + st.phase) * st.driftScale * 0.7)) % area.h +
              area.h) %
            area.h;
          const twinkle = still
            ? 0.42
            : 0.22 + 0.48 * (0.5 + 0.5 * Math.sin(flowPhase * st.speed + st.phase)) + highShimmer * 0.22;
          ink.fillStyle = `rgba(255,255,255,${clamp01(twinkle * 0.75).toFixed(3)})`;
          ink.beginPath();
          ink.arc(sx, sy, st.r, 0, TAU);
          ink.fill();
        }
        ink.restore();

        // 2) Quiet ambient drifting constellation silhouette during instrumental breaks / idle preview
        const ambientAlpha = (1 - smoothVocal) * 0.42;
        if (ambientAlpha > 0.015) {
          const shapeCount = CONSTELLATION_SHAPES.length;
          const cyclePos = ambientCycle % shapeCount;
          const curA = Math.floor(cyclePos);
          const nextA = (curA + 1) % shapeCount;
          const frac = cyclePos - curA;
          const cross = frac > 0.78 ? (frac - 0.78) / 0.22 : 0;

          const drawAmbientShape = (shapeIdx: number, weight: number, seedShift: number) => {
            if (weight <= 0.01) return;
            const sh = CONSTELLATION_SHAPES[shapeIdx];
            const spanX = Math.min(area.w * 0.88, 920) * breathScale;
            const spanY = Math.min(area.h * 0.86, 520) * breathScale;
            const cx = area.w * 0.5 + (still ? 0 : Math.sin(flowPhase * 0.19 + seedShift) * 18);
            const cy = area.h * 0.5 + (still ? 0 : Math.cos(flowPhase * 0.16 + seedShift) * 12);
            const rot = swayAngle + (seedShift % 2 === 0 ? 0.05 : -0.05);
            const cr = Math.cos(rot);
            const sr = Math.sin(rot);

            const pts = sh.points.map(([px, py], idx) => {
              const fx = (still ? 0 : Math.sin(flowPhase * 0.65 + idx * 1.9 + seedShift) * energyFloat * 0.55);
              const fy = (still ? 0 : Math.cos(flowPhase * 0.55 + idx * 2.3 + seedShift) * energyFloat * 0.55);
              const rx = px * spanX;
              const ry = py * spanY;
              return [cx + rx * cr - ry * sr + fx, cy + rx * sr + ry * cr + fy] as const;
            });

            ink.save();
            ink.lineCap = 'round';
            const edgeCount = sh.edges.length;
            const sparkPos = ((flowPhase * 0.35 + seedShift) % edgeCount + edgeCount) % edgeCount;
            const sparkEdge = Math.floor(sparkPos);
            const sparkT = sparkPos - sparkEdge;

            for (let ei = 0; ei < edgeCount; ei++) {
              const [a, b] = sh.edges[ei];
              const pa = pts[a];
              const pb = pts[b];
              ink.strokeStyle = `rgba(255,255,255,${clamp01(weight * (0.42 + highShimmer * 0.25)).toFixed(3)})`;
              ink.lineWidth = ei === sparkEdge ? 1.25 : 0.9;
              ink.beginPath();
              ink.moveTo(pa[0], pa[1]);
              ink.lineTo(pb[0], pb[1]);
              ink.stroke();

              if (!still && ei === sparkEdge) {
                const spx = pa[0] + (pb[0] - pa[0]) * sparkT;
                const spy = pa[1] + (pb[1] - pa[1]) * sparkT;
                ink.fillStyle = `rgba(255,255,255,${clamp01(weight * 1.65).toFixed(3)})`;
                ink.beginPath();
                ink.arc(spx, spy, 2.2 + smoothBeat * 1.2, 0, TAU);
                ink.fill();
              }
            }

            for (let i = 0; i < pts.length; i++) {
              const [px, py] = pts[i];
              const tw = still ? 0.85 : 0.68 + 0.32 * Math.sin(flowPhase * 1.2 + i * 1.7 + seedShift);
              ink.fillStyle = `rgba(255,255,255,${clamp01(weight * tw * 1.45).toFixed(3)})`;
              drawFourPointStar(ink, px, py, 3.8 + (i % 3 === 0 ? 1.4 : 0) + smoothBeat * 1.0, 1.1);
              ink.fill();
            }
            ink.restore();
          };

          drawAmbientShape(curA, ambientAlpha * (1 - cross), 0);
          if (cross > 0.01) {
            drawAmbientShape(nextA, ambientAlpha * cross, 2.1);
          }
        }

        // 3) Outgoing phrase ghost dissolve so shape transitions glide smoothly without snapping
        if (ghostPhrase) {
          ghostPhrase.age += dt;
          const gp = ghostPhrase.age / 0.65;
          if (gp >= 1) {
            ghostPhrase = null;
          } else {
            const ga = (1 - easeOutCubic(gp)) * 0.55;
            const gScale = 1 + gp * 0.06;
            const gLift = -gp * 18;
            ink.save();
            ink.lineCap = 'round';
            for (const [a, b] of ghostPhrase.edges) {
              const na = ghostPhrase.nodes[a];
              const nb = ghostPhrase.nodes[b];
              if (!na || !nb) continue;
              const ax = ghostPhrase.cx + (na.x - ghostPhrase.cx) * gScale;
              const ay = ghostPhrase.cy + (na.y - ghostPhrase.cy) * gScale + gLift;
              const bx = ghostPhrase.cx + (nb.x - ghostPhrase.cx) * gScale;
              const by = ghostPhrase.cy + (nb.y - ghostPhrase.cy) * gScale + gLift;
              ink.strokeStyle = `rgba(255,255,255,${(ga * 0.5).toFixed(3)})`;
              ink.lineWidth = 0.85;
              ink.beginPath();
              ink.moveTo(ax, ay);
              ink.lineTo(bx, by);
              ink.stroke();
            }
            for (const node of ghostPhrase.nodes) {
              const nx = ghostPhrase.cx + (node.x - ghostPhrase.cx) * gScale;
              const ny = ghostPhrase.cy + (node.y - ghostPhrase.cy) * gScale + gLift;
              ink.fillStyle = `rgba(255,255,255,${(ga * 0.8).toFixed(3)})`;
              drawFourPointStar(ink, nx, ny, node.r * (1 - gp * 0.25), node.r * 0.28);
              ink.fill();
            }
            ink.restore();
          }
        }

        // 4) Active lyric constellation
        if (!word || fade <= 0.01) {
          for (const btn of labelButtons) btn.hidden = true;
          if (prevScreenNodes.length > 0 && lastPhraseId >= 0) {
            ghostPhrase = {
              nodes: prevScreenNodes,
              edges: prevScreenEdges,
              age: 0,
              cx: prevCentroidX,
              cy: prevCentroidY,
            };
            prevScreenNodes = [];
            prevScreenEdges = [];
          }
          lastWord = -2;
          lastPhraseId = -1;
          reticleReady = false;
        } else if (labelButtons.length > 0) {
          const activePhraseId = word.phraseId;
          let phraseStart = active;
          while (phraseStart > 0 && list[phraseStart - 1].phraseId === activePhraseId) {
            phraseStart -= 1;
          }
          const activeLocal = active - phraseStart;
          const shape = CONSTELLATION_SHAPES[word.shapeIdx % CONSTELLATION_SHAPES.length];

          const phraseChanged = lastPhraseId >= 0 && lastPhraseId !== activePhraseId;
          if (phraseChanged && prevScreenNodes.length > 0 && !still) {
            ghostPhrase = {
              nodes: prevScreenNodes,
              edges: prevScreenEdges,
              age: 0,
              cx: prevCentroidX,
              cy: prevCentroidY,
            };
          }

          const jumped = still || lastWord < 0 || active < lastWord || active - lastWord > 1 || phraseChanged;
          if (active !== lastWord) {
            lineDrawProgress = jumped && !phraseChanged ? 1 : 0;
          } else {
            lineDrawProgress = Math.min(1, lineDrawProgress + dt / 0.24);
          }
          const drawEased = easeOutCubic(lineDrawProgress);

          const spanX = Math.min(area.w * 0.88, 920) * breathScale;
          const spanY = Math.min(area.h * 0.84, 480) * breathScale;
          const centerX = area.w * 0.5;
          const centerY = area.h * 0.5;
          const cosR = Math.cos(swayAngle);
          const sinR = Math.sin(swayAngle);

          // Compute live screen coordinates for every word drawn so far in the active phrase
          const screenX: number[] = [];
          const screenY: number[] = [];
          let sumX = 0;
          let sumY = 0;
          for (let local = 0; local <= activeLocal; local++) {
            const idx = phraseStart + local;
            const item = list[idx];
            const fx = still ? 0 : Math.sin(flowPhase * 0.65 + idx * 1.7) * energyFloat;
            const fy = still ? 0 : Math.cos(flowPhase * 0.55 + idx * 2.1) * energyFloat * 0.82;
            const rx = item.wx * spanX;
            const ry = item.wy * spanY;
            const px = centerX + rx * cosR - ry * sinR + fx;
            const py = centerY + rx * sinR + ry * cosR + fy;
            screenX.push(px);
            screenY.push(py);
            sumX += px;
            sumY += py;
          }
          const countShown = activeLocal + 1;
          const centroidX = sumX / Math.max(1, countShown);
          const centroidY = sumY / Math.max(1, countShown);

          // Build deduplicated edge list for revealed vertices: shape topology + sequential backbone
          const edgeSet = new Set<number>();
          const revealedEdges: Array<[number, number, boolean]> = [];
          const pushEdge = (a: number, b: number, isShapeChord: boolean) => {
            if (a < 0 || b < 0 || a > activeLocal || b > activeLocal || a === b) return;
            const loIdx = Math.min(a, b);
            const hiIdx = Math.max(a, b);
            const key = loIdx * 32 + hiIdx;
            if (edgeSet.has(key)) return;
            edgeSet.add(key);
            revealedEdges.push([loIdx, hiIdx, isShapeChord]);
          };
          for (const [a, b] of shape.edges) {
            pushEdge(a, b, true);
          }
          for (let local = 1; local <= activeLocal; local++) {
            pushEdge(local - 1, local, false);
          }

          // Critically-damped 2nd-order spring for the target reticle (⊕)
          const curTargetX = screenX[activeLocal];
          const curTargetY = screenY[activeLocal];
          if (!reticleReady || (jumped && !phraseChanged)) {
            targetX = curTargetX;
            targetY = curTargetY;
            targetVx = 0;
            targetVy = 0;
            reticleReady = true;
          } else {
            const omega = 12.5;
            const ax = (curTargetX - targetX) * (omega * omega) - 2 * omega * targetVx;
            const ay = (curTargetY - targetY) * (omega * omega) - 2 * omega * targetVy;
            targetVx += ax * dt;
            targetVy += ay * dt;
            targetX += targetVx * dt;
            targetY += targetVy * dt;
          }
          reticleNormX = clamp01(targetX / Math.max(1, area.w));
          reticleNormY = clamp01(targetY / Math.max(1, area.h));

          // Sketch shape-specific constellation edges with a glowing comet tip on newly forming edges
          ink.save();
          ink.lineCap = 'round';
          for (const [a, b, isShapeChord] of revealedEdges) {
            const isNewest = b === activeLocal;
            const frac = isNewest ? drawEased : 1;
            const ax = screenX[a];
            const ay = screenY[a];
            const bx = screenX[b];
            const by = screenY[b];
            const ex = ax + (bx - ax) * frac;
            const ey = ay + (by - ay) * frac;
            const baseA = isShapeChord ? 0.56 : 0.36;
            const aVal = clamp01(fade * (baseA + highShimmer * 0.22 + (isNewest ? 0.18 : 0)));

            ink.strokeStyle = `rgba(255,255,255,${aVal.toFixed(3)})`;
            ink.lineWidth = isNewest ? 1.35 : isShapeChord ? 1.05 : 0.85;
            ink.beginPath();
            ink.moveTo(ax, ay);
            ink.lineTo(ex, ey);
            ink.stroke();

            // Delicate comet spark riding the leading tip as the new line draws
            if (!still && isNewest && lineDrawProgress < 0.98) {
              ink.save();
              ink.fillStyle = `rgba(255,255,255,${clamp01(fade * 0.95).toFixed(3)})`;
              if (!low) {
                ink.shadowColor = '#ffffff';
                ink.shadowBlur = 10;
              }
              ink.beginPath();
              ink.arc(ex, ey, 2.8, 0, TAU);
              ink.fill();
              ink.restore();
            }
          }
          ink.restore();

          // Render 4-point star vertices + birth flare + pooled DOM word labels
          const nodeSnapshots: GhostNode[] = [];
          for (let local = 0; local <= activeLocal; local++) {
            const idx = phraseStart + local;
            const isActive = local === activeLocal;
            const item = list[idx];
            const ix = screenX[local];
            const iy = screenY[local];
            const birthT = still ? 1 : easeOutCubic((ms - item.start) / 280);
            const nodeAlpha = fade * (0.2 + 0.8 * birthT);
            const starR =
              (isActive ? 6.8 : item.isHero ? 5.2 : 3.8) *
              (0.4 + 0.6 * birthT) *
              (1 + highShimmer * 0.28 + (isActive ? smoothBeat * 0.22 : 0));
            nodeSnapshots.push({ x: ix, y: iy, r: starR });

            // Soft initial birth flare halo settling into the crisp star
            if (!still && birthT < 0.95) {
              const flareR = 10 + birthT * 18;
              const flareA = (1 - birthT) * fade * 0.42;
              const fg = ink.createRadialGradient(ix, iy, 1, ix, iy, flareR);
              fg.addColorStop(0, `rgba(255,255,255,${flareA.toFixed(3)})`);
              fg.addColorStop(1, 'rgba(255,255,255,0)');
              ink.fillStyle = fg;
              ink.beginPath();
              ink.arc(ix, iy, flareR, 0, TAU);
              ink.fill();
            }

            ink.save();
            ink.fillStyle = `rgba(255,255,255,${clamp01(nodeAlpha * (isActive ? 1 : 0.86)).toFixed(3)})`;
            if (!low) {
              ink.shadowColor = '#ffffff';
              ink.shadowBlur = (isActive ? 12 : 6) + highShimmer * 5;
            }
            drawFourPointStar(ink, ix, iy, starR, starR * 0.27);
            ink.fill();
            ink.restore();

            const slot = local % COUNT;
            const btn = labelButtons[slot];
            if (!btn) continue;
            btn.hidden = false;

            const step = Math.max(66, area.w / 10.2);
            if (labelWordIdxRef.current[slot] !== idx || lastWord !== active) {
              labelWordIdxRef.current[slot] = idx;
              btn.dataset.seekMs = String(item.lineStartMs);
              btn.textContent = item.text;

              let fontPx: number;
              if (isActive) {
                fontPx = Math.min(44, Math.max(26, step * 0.4));
                btn.style.fontWeight = '800';
                btn.style.letterSpacing = '-0.03em';
                btn.style.textShadow =
                  '0 2px 10px rgba(5,5,7,0.96), 0 0 18px rgba(255,255,255,0.5), 0 0 38px rgba(255,244,220,0.24)';
              } else if (item.isHero) {
                fontPx = Math.min(23, Math.max(16, step * 0.21));
                btn.style.fontWeight = '700';
                btn.style.letterSpacing = '-0.02em';
                btn.style.textShadow = '0 2px 8px rgba(5,5,7,0.94), 0 0 10px rgba(255,255,255,0.2)';
              } else {
                fontPx = Math.min(13.5, Math.max(11, step * 0.125));
                btn.style.fontWeight = '500';
                btn.style.letterSpacing = '0em';
                btn.style.textShadow = '0 1px 5px rgba(5,5,7,0.92)';
              }
              btn.style.fontSize = `${fontPx.toFixed(1)}px`;

              const maxWidth = step * (isActive ? 2.6 : item.isHero ? 1.9 : 1.5);
              if (btn.offsetWidth > maxWidth) {
                btn.style.fontSize = `${((fontPx * maxWidth) / btn.offsetWidth).toFixed(1)}px`;
              }
            }

            const ageRatio = (activeLocal - local) / Math.max(1, COUNT - 1);
            const labelOpacity = isActive
              ? nodeAlpha
              : item.isHero
                ? nodeAlpha * (0.82 - ageRatio * 0.16)
                : nodeAlpha * (0.6 - ageRatio * 0.16);
            // Keep label below star, flipping cleanly above when near bottom edge
            const nearBottom = iy > area.h - 76;
            const yOff = nearBottom
              ? isActive
                ? -56
                : item.isHero
                  ? -34
                  : -26
              : isActive
                ? 22
                : item.isHero
                  ? 12
                  : 9;
            const labelScale = isActive ? 0.92 + 0.08 * birthT : 0.95 + 0.05 * birthT;
            btn.style.opacity = clamp01(labelOpacity).toFixed(3);
            btn.style.zIndex = isActive ? '20' : item.isHero ? '10' : '5';
            btn.style.transform = `translate3d(${ix.toFixed(1)}px, ${(iy + yOff).toFixed(1)}px, 0) translateX(-50%) scale(${labelScale.toFixed(3)})`;
          }

          for (let slot = activeLocal + 1; slot < COUNT; slot++) {
            labelButtons[slot].hidden = true;
            labelWordIdxRef.current[slot] = -1;
          }

          // Save snapshot for smooth ghost dissolve on next phrase switch
          prevScreenNodes = nodeSnapshots;
          prevScreenEdges = revealedEdges.map(([a, b]) => [a, b]);
          prevCentroidX = centroidX;
          prevCentroidY = centroidY;

          // Velvety spring-damped target reticle (⊕)
          const reticleR = 15 + Math.min(6.5, smoothBeat * 4.5 + smoothDownbeat * 2.8);
          const rayLen = reticleR * (2.15 + highShimmer * 0.35);

          ink.save();
          ink.translate(targetX, targetY);
          ink.globalAlpha = fade;

          const halo = ink.createRadialGradient(0, 0, 1, 0, 0, reticleR * 1.9);
          halo.addColorStop(0, `rgba(255,255,255,${(0.3 + smoothBeat * 0.22).toFixed(3)})`);
          halo.addColorStop(0.45, `rgba(255,246,228,${(0.12 + smoothBeat * 0.1).toFixed(3)})`);
          halo.addColorStop(1, 'rgba(255,255,255,0)');
          ink.fillStyle = halo;
          ink.beginPath();
          ink.arc(0, 0, reticleR * 1.9, 0, TAU);
          ink.fill();

          ink.strokeStyle = 'rgba(255,255,255,0.94)';
          ink.lineWidth = 1.3;
          if (!low) {
            ink.shadowColor = '#ffffff';
            ink.shadowBlur = 8 + smoothBeat * 6;
          }
          ink.beginPath();
          ink.arc(0, 0, reticleR, 0, TAU);
          ink.stroke();
          ink.shadowBlur = 0;

          const rays: ReadonlyArray<[number, number]> = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          ink.lineWidth = 1.1;
          for (const [dx, dy] of rays) {
            const g = ink.createLinearGradient(0, 0, dx * rayLen, dy * rayLen);
            g.addColorStop(0, 'rgba(255,255,255,0.96)');
            g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ink.strokeStyle = g;
            ink.beginPath();
            ink.moveTo(dx * 3, dy * 3);
            ink.lineTo(dx * rayLen, dy * rayLen);
            ink.stroke();
          }

          ink.fillStyle = '#ffffff';
          if (!low) {
            ink.shadowColor = '#ffffff';
            ink.shadowBlur = 10 + smoothBeat * 8;
          }
          drawFourPointStar(ink, 0, 0, reticleR * 0.62, reticleR * 0.14);
          ink.fill();
          ink.restore();

          lastWord = active;
          lastPhraseId = activePhraseId;
        }
      }

      // ==================== LAYER 1: FLOWING LIQUID-GLASS ALBUM COVER WEBGL PASS ====================
      const mixVal = texMixRef.current;
      glPipelineRef.current?.render({
        texMix: mixVal * mixVal * (3 - 2 * mixVal),
        time: waterTime,
        bass: Math.min(1.3, smoothBass),
        mid: Math.min(1.3, smoothMid),
        high: Math.min(1.3, smoothHigh),
        beat: Math.min(1.3, smoothBeat),
        downbeat: Math.min(1.2, smoothDownbeat),
        reducedMotion: still ? 1 : 0,
        reticleX: reticleNormX,
        reticleY: reticleNormY,
        vocalActive: smoothVocal,
        flowOffsetX,
        flowOffsetY,
        flowPhase,
        primary: curPrimary,
        secondary: curSecondary,
        accent: curAccent,
      });
    };

    rafId = requestAnimationFrame(paint);
    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      if (graph) {
        graph.width = 1;
        graph.height = 1;
      }
    };
  }, [viewport, performanceMode, dprCap, isVisible]);

  const constellationOverlay = (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <canvas ref={chartRef} aria-hidden="true" className="absolute inset-0 h-full w-full" />
      <div
        ref={labelsRef}
        style={{ fontFamily: "'Plus Jakarta Sans', 'Noto Sans Devanagari', 'Nirmala UI', sans-serif" }}
        className="absolute inset-0 text-white"
      >
        {Array.from({ length: COUNT }, (_, slot) => (
          <button
            key={slot}
            type="button"
            hidden
            dir="auto"
            onClick={(e) => {
              const raw = e.currentTarget.dataset.seekMs;
              const seekMs = raw ? Number(raw) : NaN;
              if (Number.isFinite(seekMs)) seekRef.current(seekMs);
            }}
            className="pointer-events-auto absolute left-0 top-0 cursor-pointer border-0 bg-transparent p-0 whitespace-nowrap leading-[1.25] text-white transition-opacity hover:opacity-100 focus:outline-none will-change-[transform,opacity]"
          />
        ))}
      </div>
    </div>
  );

  const fallbackBg = useMemo(
    () =>
      `radial-gradient(circle at 24% 30%, ${palettePrimary}66 0%, transparent 56%), radial-gradient(circle at 76% 68%, ${paletteSecondary}60 0%, transparent 58%), radial-gradient(circle at 50% 48%, ${paletteAccent}2e 0%, #090a12 80%)`,
    [palettePrimary, paletteSecondary, paletteAccent]
  );

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#070810] select-none">
      {/* Guaranteed CSS glassy-water fallback beneath WebGL so a solid black screen is impossible */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ background: fallbackBg }}
      >
        {albumArtUrl ? (
          <img
            src={albumArtUrl}
            alt=""
            className="h-full w-full scale-110 object-cover opacity-80"
            style={{ filter: 'blur(18px) saturate(1.25) brightness(0.68)' }}
          />
        ) : null}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0) 36%, rgba(255,255,255,0.06) 54%, rgba(5,5,9,0.45) 100%)',
          }}
        />
      </div>
      <canvas
        ref={backdropRef}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full transition-opacity duration-300"
        style={{ opacity: 0 }}
      />
      {viewport ? (
        createPortal(constellationOverlay, viewport)
      ) : (
        <div className="pointer-events-none absolute inset-x-0 top-20 bottom-44 overflow-hidden">
          {constellationOverlay}
        </div>
      )}
    </div>
  );
});

export default ConstellationWaveStage;
