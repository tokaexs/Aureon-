import { memo, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Atom, Share2 } from 'lucide-react';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import type { ElementsSubMode } from '@/types/cleflyric';
import { audioEngine } from '@/utils/audioAnalyser';
import { ensureVibrantRgb, type Rgb } from '@/utils/edgeLight';
import {
  type ChemicalElement,
  ELEMENTS,
  fuseWordWithElements,
  getCategoryGlowRgb,
  getCategoryLabel,
  hashString,
  type WordSegment,
} from '@/utils/periodicElements';
import { getLiveProgressMs } from '@/utils/playbackClock';
import { getBeatState, getSongBpm, getTapBeatOverride, hexToRgb } from '@/utils/starBeat';

interface TileShockwave {
  col: number;
  row: number;
  rCells: number;
  maxCells: number;
  speed: number;
  alpha: number;
  color: Rgb;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: Rgb;
}

interface StarNode {
  el: ChemicalElement;
  baseTheta: number;
  basePhi: number;
  radiusFrac: number;
  size: number;
  phase: number;
}

interface ConstellationTarget {
  el: ChemicalElement;
  tx: number; // normalized offset around center (-1..1)
  ty: number;
  tz: number;
  isHero: boolean;
}

const STANDOFF_SAMPLES = [
  'Oh Neon sparks in Carbon skies',
  'Gold fire rises with Oxygen light',
  'Silver waves drift in Argon night',
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function project3D(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  rotX: number,
  rotY: number,
  perspective = 1200
): { sx: number; sy: number; scale: number; pz: number } {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const x1 = x * cosY + z * sinY;
  const z1 = -x * sinY + z * cosY;

  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const y2 = y * cosX - z1 * sinX;
  const z2 = y * sinX + z1 * cosX;

  const denom = Math.max(220, perspective - z2);
  const scale = perspective / denom;
  return { sx: cx + x1 * scale, sy: cy + y2 * scale, scale, pz: z2 };
}

function evalQuadBezier(
  x0: number,
  y0: number,
  mx: number,
  my: number,
  x1: number,
  y1: number,
  t: number
): { x: number; y: number } {
  const inv = 1 - t;
  return {
    x: inv * inv * x0 + 2 * inv * t * mx + t * t * x1,
    y: inv * inv * y0 + 2 * inv * t * my + t * t * y1,
  };
}

function rgbStr([r, g, b]: Rgb, a: number): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Math.min(1, Math.max(0, a)).toFixed(3)})`;
}

function buildConstellationTargets(
  ignited: ChemicalElement[],
  seed: number
): ConstellationTarget[] {
  const nodes: Array<{ el: ChemicalElement; isHero: boolean }> = ignited.map((el) => ({
    el,
    isHero: true,
  }));

  // Pad single-element lines gracefully to a 3-node harmonic molecule
  const needed = Math.max(0, 3 - nodes.length);
  for (let i = 0; i < needed; i++) {
    const companion = ELEMENTS[(seed + i * 19 + 7) % ELEMENTS.length];
    if (!nodes.some((n) => n.el.number === companion.number)) {
      nodes.push({ el: companion, isHero: false });
    }
  }

  const count = Math.min(7, nodes.length);
  const out: ConstellationTarget[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (seed % 7) * 0.45 - Math.PI * 0.5;
    const rx = 0.3 + (i % 2) * 0.08;
    const ry = 0.25 + ((i + 1) % 2) * 0.07;
    const tz = Math.sin(angle * 2 + seed) * 140;
    out.push({
      el: nodes[i].el,
      tx: Math.cos(angle) * rx,
      ty: Math.sin(angle) * ry,
      tz,
      isHero: nodes[i].isHero,
    });
  }
  return out;
}

export const PeriodicTableStage = memo(function PeriodicTableStage() {
  const { lyrics, activeIndex, track, seekToLine } = useSyncedLyricIndex();
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);
  const subMode = useCleflyricStore((s) => s.elementsSubMode);
  const setSubMode = useCleflyricStore((s) => s.setElementsSubMode);

  const hasLyrics = Boolean(lyrics && lyrics.lines.length > 0);
  const effectiveIdx = hasLyrics ? activeIndex : 0;

  const activeText = useMemo(() => {
    const line = lyrics?.lines[activeIndex]?.text?.trim();
    if (line) return line;
    if (track?.title?.trim()) return track.title.trim();
    return STANDOFF_SAMPLES[0];
  }, [lyrics, activeIndex, track?.title]);

  const prevLineObj = hasLyrics && activeIndex > 0 ? lyrics!.lines[activeIndex - 1] : null;
  const nextLineObj =
    hasLyrics && lyrics && activeIndex + 1 < lyrics.lines.length
      ? lyrics.lines[activeIndex + 1]
      : null;

  const prevText = prevLineObj?.text?.trim() || (!track ? 'Hydrogen • Helium • Lithium' : '');
  const nextText = nextLineObj?.text?.trim() || (!track ? STANDOFF_SAMPLES[1] : '');

  const fused = useMemo(() => {
    const tokens = activeText.split(/(\s+)/);
    const wordSegments: Array<{ key: string; segments: WordSegment[] }> = [];
    const seen = new Set<number>();
    const ignited: ChemicalElement[] = [];

    tokens.forEach((tok, i) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) {
        wordSegments.push({ key: `ws-${i}`, segments: [{ type: 'text', text: tok }] });
        return;
      }
      const maxTiles = tok.length >= 9 ? 2 : 1;
      const { segments, matched } = fuseWordWithElements(tok, maxTiles);
      wordSegments.push({ key: `w-${i}`, segments });
      for (const el of matched) {
        if (!seen.has(el.number)) {
          seen.add(el.number);
          ignited.push(el);
        }
      }
    });

    const fallbackElement =
      ignited.length === 0
        ? ELEMENTS[hashString(`${track?.id ?? 'cleflyric'}-${effectiveIdx}`) % ELEMENTS.length]
        : null;

    if (fallbackElement) {
      ignited.push(fallbackElement);
    }

    return { wordSegments, ignited, fallbackElement };
  }, [activeText, track?.id, effectiveIdx]);

  const primaryElement = fused.ignited[0] ?? ELEMENTS[7]; // Oxygen default

  const primaryRgbTarget = useMemo<Rgb>(
    () => ensureVibrantRgb(hexToRgb(palette.primary, [139, 92, 246])),
    [palette.primary]
  );
  const accentRgbTarget = useMemo<Rgb>(
    () => ensureVibrantRgb(hexToRgb(palette.accent, [56, 189, 248])),
    [palette.accent]
  );
  const secondaryRgbTarget = useMemo<Rgb>(
    () => ensureVibrantRgb(hexToRgb(palette.secondary, [236, 72, 153])),
    [palette.secondary]
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ignitedListRef = useRef<ChemicalElement[]>(fused.ignited);
  const ignitedSetRef = useRef<Set<number>>(new Set(fused.ignited.map((e) => e.number)));
  const primaryElementRef = useRef<ChemicalElement>(primaryElement);
  const wordPulseRef = useRef(0);
  const transitionTriggerRef = useRef(false);
  const prevConstellationRef = useRef<ConstellationTarget[]>([]);
  const constellationTargetsRef = useRef<ConstellationTarget[]>(
    buildConstellationTargets(fused.ignited, hashString(`${track?.id ?? 'idle'}-${effectiveIdx}`))
  );

  useEffect(() => {
    prevConstellationRef.current = constellationTargetsRef.current;
    ignitedListRef.current = fused.ignited;
    ignitedSetRef.current = new Set(fused.ignited.map((e) => e.number));
    primaryElementRef.current = primaryElement;
    constellationTargetsRef.current = buildConstellationTargets(
      fused.ignited,
      hashString(`${track?.id ?? 'idle'}-${effectiveIdx}`)
    );
    wordPulseRef.current = 1.0;
    transitionTriggerRef.current = true;
  }, [fused, primaryElement, track?.id, effectiveIdx]);

  const liveRef = useRef({
    primaryRgb: primaryRgbTarget,
    accentRgb: accentRgbTarget,
    secondaryRgb: secondaryRgbTarget,
    vibeEnergy,
    beatSync,
    reducedMotion,
    isPlaying,
    hideHud,
    trackId: track?.id,
    subMode,
    effectiveIntensity: reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1),
  });
  liveRef.current = {
    primaryRgb: primaryRgbTarget,
    accentRgb: accentRgbTarget,
    secondaryRgb: secondaryRgbTarget,
    vibeEnergy,
    beatSync,
    reducedMotion,
    isPlaying,
    hideHud,
    trackId: track?.id,
    subMode,
    effectiveIntensity: reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1),
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1280;
    let h = canvas.clientHeight || 720;
    const dprCap = performanceMode === 'low' ? 1 : performanceMode === 'balanced' ? 1.25 : 1.5;
    let dpr = Math.min(window.devicePixelRatio || 1, dprCap);

    const resize = () => {
      w = canvas.clientWidth || 1280;
      h = canvas.clientHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Build deterministic 3D cosmic star-field positions for all 118 elements
    const starNodes: StarNode[] = ELEMENTS.map((el, i) => {
      const goldenAngle = i * 2.399963229728653;
      const phi = Math.acos(1 - (2 * (i + 0.5)) / ELEMENTS.length);
      return {
        el,
        baseTheta: goldenAngle,
        basePhi: phi,
        radiusFrac: 0.38 + ((i * 37) % 100) / 280,
        size: 1.4 + (i % 4) * 0.45,
        phase: (i * 0.73) % (Math.PI * 2),
      };
    });

    const ignitionLevels = new Float32Array(ELEMENTS.length);
    const colLevels = new Float32Array(18);
    const tileWaveLift = new Float32Array(ELEMENTS.length);
    const shockwaves: TileShockwave[] = [];
    const dust: DustParticle[] = [];

    // Smoothly interpolated constellation node coordinates
    const nodePos = new Map<number, { x: number; y: number; z: number; alpha: number }>();

    const curPrimary: Rgb = [...liveRef.current.primaryRgb];
    const curAccent: Rgb = [...liveRef.current.accentRgb];
    const curSecondary: Rgb = [...liveRef.current.secondaryRgb];

    let rafId = 0;
    let lastNow = performance.now();
    let t = 0;
    let modeMix = liveRef.current.subMode === 'constellation-bond' ? 1 : 0;
    let orbitAngle = 0;
    let bondProgress = 1;
    let lastBeatIdx = -999;
    let smoothHigh = 0;
    let safeTopSmooth = liveRef.current.hideHud ? 48 : 126;
    let safeBottomSmooth = liveRef.current.hideHud ? 64 : 204;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const spawnShockwaveFromElement = (el: ChemicalElement, color: Rgb, strong: boolean) => {
      if (liveRef.current.reducedMotion || performanceMode === 'low') return;
      if (shockwaves.length >= 6) shockwaves.shift();
      shockwaves.push({
        col: el.col,
        row: el.row,
        rCells: 0.4,
        maxCells: strong ? 15 : 10,
        speed: strong ? 11.5 : 8.5,
        alpha: strong ? 0.65 : 0.42,
        color,
      });
    };

    const dissolveOldConstellation = (oldNodes: ConstellationTarget[], color: Rgb) => {
      if (liveRef.current.reducedMotion || performanceMode === 'low') return;
      const cx = w * 0.5;
      const cy = h * 0.47;
      for (const n of oldNodes) {
        const px = cx + n.tx * w;
        const py = cy + n.ty * h;
        const count = performanceMode === 'balanced' ? 4 : 7;
        for (let i = 0; i < count && dust.length < 140; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 28 + Math.random() * 95;
          dust.push({
            x: px,
            y: py,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0,
            maxLife: 0.9 + Math.random() * 0.85,
            size: 1.5 + Math.random() * 2.2,
            color,
          });
        }
      }
    };

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const {
        primaryRgb: tgtP,
        accentRgb: tgtA,
        secondaryRgb: tgtS,
        vibeEnergy: energy,
        beatSync: syncOn,
        reducedMotion: rm,
        isPlaying: playing,
        hideHud: hudHidden,
        trackId,
        subMode: activeSubMode,
      } = liveRef.current;

      // Smooth ~600ms color lerp on track change
      const cLerp = 1 - Math.exp(-dt * 5.0);
      curPrimary[0] += (tgtP[0] - curPrimary[0]) * cLerp;
      curPrimary[1] += (tgtP[1] - curPrimary[1]) * cLerp;
      curPrimary[2] += (tgtP[2] - curPrimary[2]) * cLerp;
      curAccent[0] += (tgtA[0] - curAccent[0]) * cLerp;
      curAccent[1] += (tgtA[1] - curAccent[1]) * cLerp;
      curAccent[2] += (tgtA[2] - curAccent[2]) * cLerp;
      curSecondary[0] += (tgtS[0] - curSecondary[0]) * cLerp;
      curSecondary[1] += (tgtS[1] - curSecondary[1]) * cLerp;
      curSecondary[2] += (tgtS[2] - curSecondary[2]) * cLerp;

      // Smooth sub-mode crossfade
      const targetMix = activeSubMode === 'constellation-bond' ? 1 : 0;
      modeMix += (targetMix - modeMix) * (1 - Math.exp(-dt * (rm ? 12 : 4.5)));
      const reactorAlpha = Math.max(0, 1 - modeMix);
      const constellationAlpha = Math.max(0, modeMix);

      // Audio & monotonic beat clock
      const sample = syncOn ? audioEngine.sample(dt, energy, trackId, playing) : null;
      const tapOverride = syncOn ? getTapBeatOverride(trackId) : null;
      const bpm = tapOverride?.bpm ?? getSongBpm(energy, trackId);
      const starBeat = syncOn
        ? getBeatState(getLiveProgressMs(), bpm, playing, tapOverride?.phaseAnchorMs ?? 0)
        : null;

      const bass = sample ? sample.bass : 0;
      const midE = sample ? sample.mid : 0;
      const highE = sample ? sample.high : 0;
      const intensity = liveRef.current.effectiveIntensity;
      const bp =
        playing && !rm && syncOn
          ? Math.min(
              1.4,
              Math.max(
                sample ? sample.beatPulse * 0.72 + sample.bass * 0.28 : 0,
                starBeat ? starBeat.beatPulse * (starBeat.isBarDownbeat ? 1.0 : 0.82) : 0
              ) * Math.max(0.25, intensity)
            )
          : 0;

      const highTarget =
        playing && !rm && syncOn ? Math.min(1.3, highE * Math.max(0.25, intensity)) : 0;
      const highRate = highTarget > smoothHigh ? 14 : 6.5;
      smoothHigh += (highTarget - smoothHigh) * (1 - Math.exp(-dt * highRate));

      wordPulseRef.current = Math.max(0, wordPulseRef.current * Math.exp(-dt * 4.2));
      if (wordPulseRef.current < 0.01) wordPulseRef.current = 0;

      t += dt * (rm ? 0.16 : 1 + bp * 0.45);
      orbitAngle += dt * (rm ? 0.03 : playing ? 0.16 + bp * 0.24 + bass * 0.12 : 0.07);
      bondProgress = Math.min(1, bondProgress + dt * (rm ? 4 : 1.45));

      const cx = w * 0.5;
      const cy = h * 0.47;

      // Trigger shockwaves & constellation dissolve on lyric change
      if (transitionTriggerRef.current) {
        transitionTriggerRef.current = false;
        bondProgress = 0.08;
        const primary = primaryElementRef.current;
        const catCol = getCategoryGlowRgb(primary.category, curPrimary, curAccent);
        for (const el of ignitedListRef.current.slice(0, 2)) {
          spawnShockwaveFromElement(el, getCategoryGlowRgb(el.category, curPrimary, curAccent), true);
        }
        dissolveOldConstellation(prevConstellationRef.current, catCol);
      } else if (
        !rm &&
        playing &&
        starBeat &&
        starBeat.beatIndex !== lastBeatIdx &&
        starBeat.isBarDownbeat
      ) {
        lastBeatIdx = starBeat.beatIndex;
        if (reactorAlpha > 0.25) {
          const el = primaryElementRef.current;
          spawnShockwaveFromElement(el, getCategoryGlowRgb(el.category, curPrimary, curAccent), false);
        }
      }

      // Smoothly ramp tile ignition & spectrum levels
      const ignitedSet = ignitedSetRef.current;
      for (let i = 0; i < ELEMENTS.length; i++) {
        const el = ELEMENTS[i];
        const target = ignitedSet.has(el.number) ? 1 : 0;
        ignitionLevels[i] += (target - ignitionLevels[i]) * Math.min(1, dt * (target ? 10 : 4.2));
        tileWaveLift[i] *= Math.exp(-dt * 6.0);
      }

      const bands = sample?.bands;
      for (let c = 0; c < 18; c++) {
        let target = 0.07;
        if (playing && bands && bands.length > 0) {
          const idx = Math.min(bands.length - 1, Math.floor((c / 18) * bands.length * 0.85));
          target = Math.max(0.07, Math.min(1, (bands[idx] ?? 0) / 255));
        } else if (playing) {
          target = 0.22 + 0.28 * Math.abs(Math.sin(t * 2 + c * 0.42));
        }
        colLevels[c] += (target - colLevels[c]) * Math.min(1, dt * (target > colLevels[c] ? 16 : 5.5));
      }

      // Advance tile-origin shockwaves & apply piano-key lift to neighboring tiles
      for (let si = shockwaves.length - 1; si >= 0; si--) {
        const sw = shockwaves[si];
        sw.rCells += sw.speed * dt;
        const frac = sw.rCells / sw.maxCells;
        if (frac >= 1) {
          shockwaves.splice(si, 1);
          continue;
        }
        const waveEnv = (1 - frac) * sw.alpha;
        for (let i = 0; i < ELEMENTS.length; i++) {
          const el = ELEMENTS[i];
          const dist = Math.hypot(el.col - sw.col, el.row - sw.row);
          const diff = Math.abs(dist - sw.rCells);
          if (diff < 1.15) {
            const k = (1 - diff / 1.15) * waveEnv;
            if (k > tileWaveLift[i]) tileWaveLift[i] = k;
          }
        }
      }

      // ============== CLEAR & DEEP QUANTUM BACKGROUND ==============
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#030309';
      ctx.fillRect(0, 0, w, h);

      const bgA = ctx.createRadialGradient(w * 0.22, h * 0.22, 0, w * 0.22, h * 0.22, Math.max(w, h) * 0.56);
      bgA.addColorStop(0, rgbStr(curPrimary, 0.2 + bp * 0.08));
      bgA.addColorStop(1, 'rgba(3,3,9,0)');
      ctx.fillStyle = bgA;
      ctx.fillRect(0, 0, w, h);

      const bgB = ctx.createRadialGradient(w * 0.8, h * 0.78, 0, w * 0.8, h * 0.78, Math.max(w, h) * 0.54);
      bgB.addColorStop(0, rgbStr(curAccent, 0.16 + midE * 0.08));
      bgB.addColorStop(1, 'rgba(3,3,9,0)');
      ctx.fillStyle = bgB;
      ctx.fillRect(0, 0, w, h);

      // ============== SUB-MODE 1: QUANTUM REACTOR ==============
      if (reactorAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = reactorAlpha;

        // Safe zone keeping ALL 7 main rows + Lanthanides + Actinides (row 8.48) cleanly above PlaybackDock
        const safeLerp = 1 - Math.exp(-dt * 8);
        safeTopSmooth += ((hudHidden ? 48 : 126) - safeTopSmooth) * safeLerp;
        safeBottomSmooth += ((hudHidden ? 64 : 204) - safeBottomSmooth) * safeLerp;
        const safeX = Math.max(32, w * 0.055);
        const safeTop = safeTopSmooth;
        const safeBottom = safeBottomSmooth;
        const availW = Math.max(220, w - safeX * 2);
        const availH = Math.max(160, h - safeTop - safeBottom);
        const gap = Math.max(3, Math.min(7, availW * 0.0045));
        const cellW = Math.min(
          (availW - gap * 17) / 18,
          ((availH * 0.92 - gap * 8.48) / 9.48) / 0.96
        );
        const cellH = cellW * 0.96;
        const gridW = cellW * 18 + gap * 17;
        const gridH = cellH * 9.48 + gap * 8.48;
        const gridOriginX = -gridW * 0.5;
        const gridOriginY = -gridH * 0.5;
        const gridCenterY = safeTop + availH * 0.5;

        const flat3D = rm || performanceMode === 'low';
        const rotX = flat3D ? 0 : 0.1 + Math.sin(t * 0.42) * 0.035 + bp * 0.025;
        const rotY = flat3D ? 0 : Math.cos(t * 0.34) * 0.05;

        const projectedIgnited: Array<{ x: number; y: number; level: number; el: ChemicalElement; col: Rgb }> = [];

        // Project & sort tiles lightly by depth (ignited lifted tiles drawn last on top)
        const normalTiles: number[] = [];
        const liftedTiles: number[] = [];
        for (let i = 0; i < ELEMENTS.length; i++) {
          if (ignitionLevels[i] > 0.08) liftedTiles.push(i);
          else normalTiles.push(i);
        }

        const renderTile = (i: number) => {
          const el = ELEMENTS[i];
          const ig = ignitionLevels[i];
          const wave = tileWaveLift[i];
          const catCol = getCategoryGlowRgb(el.category, curPrimary, curAccent);
          const colLvl = colLevels[Math.min(17, el.col)];
          const rowFromBottom = Math.max(0, 7 - Math.min(7, el.row)) / 7;
          const eqLit = Math.max(0, Math.min(1, (colLvl - rowFromBottom * 0.65) * 2.2));

          const lx = gridOriginX + el.col * (cellW + gap) + cellW * 0.5;
          const ly = gridOriginY + el.row * (cellH + gap) + cellH * 0.5;
          const lz = flat3D ? 0 : ig * (68 + bp * 26) + wave * 34;

          const p = project3D(lx, ly, lz, cx, gridCenterY, rotX, rotY, 1200);
          const tw = cellW * p.scale * (1 + ig * 0.14 + wave * 0.06);
          const th = cellH * p.scale * (1 + ig * 0.14 + wave * 0.06);
          const dx = p.sx - tw * 0.5;
          const dy = p.sy - th * 0.5;

          if (ig > 0.06) {
            projectedIgnited.push({ x: p.sx, y: p.sy, level: ig, el, col: catCol });
          }

          const fillA = 0.032 + eqLit * 0.11 + wave * 0.24 + ig * 0.4;
          const strokeA = 0.12 + eqLit * 0.26 + wave * 0.55 + ig * 0.72;

          ctx.save();
          if (ig > 0.15 && performanceMode !== 'low') {
            ctx.shadowColor = rgbStr(catCol, ig * 0.9);
            ctx.shadowBlur = 16 + ig * 18 + bp * 12;
          } else if (wave > 0.2 && performanceMode === 'high') {
            ctx.shadowColor = rgbStr(catCol, wave * 0.65);
            ctx.shadowBlur = 10;
          }

          drawRoundedRect(ctx, dx, dy, tw, th, Math.max(3, tw * 0.14));
          ctx.fillStyle = rgbStr(catCol, fillA);
          ctx.fill();
          ctx.lineWidth = ig > 0.2 ? 1.55 : wave > 0.2 ? 1.15 : 0.75;
          ctx.strokeStyle =
            ig > 0.25 ? rgbStr([255, 255, 255], Math.min(0.95, strokeA)) : rgbStr(catCol, strokeA);
          ctx.stroke();
          ctx.restore();

          if (tw >= 20) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const symA = 0.22 + eqLit * 0.22 + wave * 0.45 + ig * 0.75;
            ctx.fillStyle =
              ig > 0.3 ? rgbStr([255, 255, 255], Math.min(1, symA)) : rgbStr(catCol, Math.min(0.9, symA + 0.15));
            ctx.font = `700 ${Math.max(8, Math.round(tw * 0.38))}px "Plus Jakarta Sans", system-ui, sans-serif`;
            ctx.fillText(el.symbol, p.sx, p.sy + th * 0.04);

            if (tw >= 32) {
              ctx.textAlign = 'left';
              ctx.font = `500 ${Math.max(6, Math.round(tw * 0.17))}px "JetBrains Mono", monospace`;
              ctx.fillStyle = `rgba(255,255,255,${(0.18 + wave * 0.35 + ig * 0.6).toFixed(3)})`;
              ctx.fillText(String(el.number), dx + tw * 0.11, dy + th * 0.2);
            }
          }
        };

        for (const i of normalTiles) renderTile(i);
        for (const i of liftedTiles) renderTile(i);

        // Soft radial depth vignette focusing the eye straight onto the center reactor
        const vignette = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.1, cx, cy, Math.max(w, h) * 0.64);
        vignette.addColorStop(0, 'rgba(3,3,9,0.52)');
        vignette.addColorStop(0.55, 'rgba(3,3,9,0.18)');
        vignette.addColorStop(1, 'rgba(3,3,9,0.68)');
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, w, h);

        // Luminous curved photon plasma streams + traveling sparks + covalent links
        ctx.save();
        ctx.globalCompositeOperation = 'screen';

        for (let idx = 0; idx < projectedIgnited.length; idx++) {
          const ip = projectedIgnited[idx];
          const mx = (ip.x + cx) * 0.5 + (ip.y - cy) * 0.18;
          const my = (ip.y + cy) * 0.5 - (ip.x - cx) * 0.18;

          const outerGrad = ctx.createLinearGradient(ip.x, ip.y, cx, cy);
          outerGrad.addColorStop(0, rgbStr(ip.col, ip.level * 0.62));
          outerGrad.addColorStop(0.55, rgbStr(curPrimary, ip.level * 0.38));
          outerGrad.addColorStop(1, 'rgba(255,255,255,0)');

          // Outer bloom stream
          ctx.strokeStyle = outerGrad;
          ctx.lineWidth = 4.5 + ip.level * 3 + bp * 2;
          ctx.beginPath();
          ctx.moveTo(ip.x, ip.y);
          ctx.quadraticCurveTo(mx, my, cx, cy);
          ctx.stroke();

          // Crisp inner core stream
          ctx.strokeStyle = rgbStr([255, 255, 255], ip.level * 0.55);
          ctx.lineWidth = 1.2 + ip.level * 0.6;
          ctx.beginPath();
          ctx.moveTo(ip.x, ip.y);
          ctx.quadraticCurveTo(mx, my, cx, cy);
          ctx.stroke();

          // 2 traveling glowing photon sparks along the plasma arc
          if (!rm && performanceMode !== 'low') {
            for (let k = 0; k < 2; k++) {
              const sFrac = (t * (0.95 + bp * 0.4) + k * 0.5 + idx * 0.23) % 1;
              const sp = evalQuadBezier(ip.x, ip.y, mx, my, cx, cy, sFrac);
              ctx.fillStyle = '#ffffff';
              ctx.shadowColor = rgbStr(ip.col, 0.95);
              ctx.shadowBlur = 12;
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, 2.4 + bp * 1.4, 0, Math.PI * 2);
              ctx.fill();
              ctx.shadowBlur = 0;
            }
          }
        }

        // Covalent energy beams between 2+ matched elements
        if (projectedIgnited.length >= 2) {
          for (let i = 0; i < projectedIgnited.length - 1; i++) {
            const a = projectedIgnited[i];
            const b = projectedIgnited[i + 1];
            const bondShimmer = smoothHigh * (0.55 + 0.45 * Math.sin(t * 9.5 + i * 2.1));
            const bondGrad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
            bondGrad.addColorStop(0, rgbStr(a.col, 0.58 * a.level));
            bondGrad.addColorStop(0.5, rgbStr([255, 255, 255], Math.min(0.92, 0.52 + bondShimmer * 0.32)));
            bondGrad.addColorStop(1, rgbStr(b.col, 0.58 * b.level));
            ctx.strokeStyle = bondGrad;
            ctx.lineWidth = 1.3 + bp * 0.9 + bondShimmer * 0.45;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        // Real-shell 3D-tilted Bohr atomic orbitals around center lyric
        const activeEl = primaryElementRef.current;
        const activeCol = getCategoryGlowRgb(activeEl.category, curPrimary, curAccent);
        const shells = activeEl.shells;
        const visibleShells = Math.min(4, Math.max(2, shells.length));
        const baseOrbitR = Math.min(w, h) * (0.2 + bp * 0.03);
        const shellColors: Rgb[] = [activeCol, curPrimary, curAccent, curSecondary];

        for (let s = 0; s < visibleShells; s++) {
          const rx = baseOrbitR * (0.72 + s * 0.25);
          const ry = rx * (0.34 + (s % 2) * 0.09);
          const tilt = (s / visibleShells) * Math.PI + (rm ? 0 : t * (0.14 + (s % 2 === 0 ? 0.08 : -0.07)));
          const scol = shellColors[s % shellColors.length];

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(tilt);

          ctx.strokeStyle = rgbStr(scol, 0.24 + bp * 0.24 + highE * 0.12);
          ctx.lineWidth = 1.2 + bp * 0.5;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          if (!rm) {
            const eCount = Math.min(5, Math.max(1, Math.ceil((shells[s] ?? 2) / 3)));
            const speed =
              (0.75 + (visibleShells - s) * 0.34) * (s % 2 === 0 ? 1 : -1) * (1 + bp * 0.48);
            for (let e = 0; e < eCount; e++) {
              const theta = t * speed + (e / eCount) * Math.PI * 2 + s * 1.1;
              const ex = Math.cos(theta) * rx;
              const ey = Math.sin(theta) * ry;
              const prevTheta = theta - 0.36 * Math.sign(speed);
              const px = Math.cos(prevTheta) * rx;
              const py = Math.sin(prevTheta) * ry;

              const tail = ctx.createLinearGradient(px, py, ex, ey);
              tail.addColorStop(0, rgbStr(scol, 0));
              tail.addColorStop(1, 'rgba(255,255,255,0.85)');
              ctx.strokeStyle = tail;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(ex, ey);
              ctx.stroke();

              ctx.fillStyle = '#ffffff';
              ctx.shadowColor = rgbStr(scol, 0.95);
              ctx.shadowBlur = performanceMode === 'low' ? 0 : 12;
              ctx.beginPath();
              ctx.arc(ex, ey, 2.7 + bp * 1.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.shadowBlur = 0;
            }
          }

          ctx.restore();
        }

        ctx.restore();
        ctx.restore();
      }

      // ============== SUB-MODE 2: CONSTELLATION BOND ==============
      if (constellationAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = constellationAlpha;

        const fieldR = Math.min(w, h);
        const camRotX = rm ? 0 : 0.14 + Math.sin(t * 0.28) * 0.08;
        const camRotY = rm ? 0 : orbitAngle;

        // Deep 3D floating element star-field
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const sn of starNodes) {
          const r = fieldR * sn.radiusFrac;
          const x = r * Math.sin(sn.basePhi) * Math.cos(sn.baseTheta);
          const y = r * Math.cos(sn.basePhi) * 0.72;
          const z = r * Math.sin(sn.basePhi) * Math.sin(sn.baseTheta);
          const p = project3D(x, y, z, cx, cy, camRotX, camRotY, 1050);
          const depthA = Math.min(1, Math.max(0.08, (p.scale - 0.55) * 1.1));
          const twinkle = 0.6 + 0.4 * Math.sin(t * 2.1 + sn.phase);
          const catCol = getCategoryGlowRgb(sn.el.category, curPrimary, curAccent);
          const a = depthA * twinkle * (0.34 + highE * 0.24);

          ctx.fillStyle = rgbStr(catCol, a);
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, sn.size * p.scale, 0, Math.PI * 2);
          ctx.fill();

          if (p.scale > 0.92 && performanceMode !== 'low') {
            ctx.font = `600 ${Math.round(9 * p.scale)}px "Plus Jakarta Sans", system-ui, sans-serif`;
            ctx.fillStyle = rgbStr(catCol, a * 0.8);
            ctx.fillText(sn.el.symbol, p.sx, p.sy - 10 * p.scale);
          }
        }

        // Smoothly interpolate active molecular constellation nodes into geometric harmony
        const targets = constellationTargetsRef.current;
        const projectedNodes: Array<{
          x: number;
          y: number;
          z: number;
          el: ChemicalElement;
          col: Rgb;
          isHero: boolean;
        }> = [];

        for (const tgt of targets) {
          let cur = nodePos.get(tgt.el.number);
          if (!cur) {
            cur = {
              x: (Math.random() - 0.5) * 0.85,
              y: (Math.random() - 0.5) * 0.75,
              z: -240,
              alpha: 0,
            };
            nodePos.set(tgt.el.number, cur);
          }
          const k = 1 - Math.exp(-dt * (rm ? 12 : 4.2));
          cur.x += (tgt.tx - cur.x) * k;
          cur.y += (tgt.ty - cur.y) * k;
          cur.z += (tgt.tz - cur.z) * k;
          cur.alpha += (1 - cur.alpha) * k;

          const p = project3D(
            cur.x * w * 0.82,
            cur.y * h * 0.82,
            cur.z,
            cx,
            cy,
            camRotX * 0.35,
            camRotY * 0.3,
            1150
          );
          projectedNodes.push({
            x: p.sx,
            y: p.sy,
            z: p.pz,
            el: tgt.el,
            col: getCategoryGlowRgb(tgt.el.category, curPrimary, curAccent),
            isHero: tgt.isHero,
          });
        }

        // Glowing covalent bond lasers (single/double crisp beams + traveling energy pulses)
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < projectedNodes.length; i++) {
          const a = projectedNodes[i];
          const b = projectedNodes[(i + 1) % projectedNodes.length];
          const segStart = i / Math.max(1, projectedNodes.length);
          const segAlpha = Math.max(0, Math.min(1, (bondProgress - segStart * 0.65) * 2.4));
          if (segAlpha <= 0.02) continue;

          const bx = a.x + (b.x - a.x) * segAlpha;
          const by = a.y + (b.y - a.y) * segAlpha;
          const isDouble = (i + a.el.number) % 3 === 0;
          const shimmer = smoothHigh * (0.55 + 0.45 * Math.sin(t * 9.5 + i * 2.1));

          const bondGrad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
          bondGrad.addColorStop(0, rgbStr(a.col, 0.85 * segAlpha));
          bondGrad.addColorStop(0.5, rgbStr([255, 255, 255], Math.min(0.98, 0.72 + shimmer * 0.24) * segAlpha));
          bondGrad.addColorStop(1, rgbStr(b.col, 0.85 * segAlpha));

          const drawLine = (ox: number, oy: number) => {
            ctx.strokeStyle = bondGrad;
            ctx.lineWidth = (isDouble ? 1.5 : 2.2) + bp * 1.4;
            ctx.shadowColor = rgbStr(a.col, 0.9);
            ctx.shadowBlur = performanceMode === 'low' ? 0 : 12 + bp * 10;
            ctx.beginPath();
            ctx.moveTo(a.x + ox, a.y + oy);
            ctx.lineTo(bx + ox, by + oy);
            ctx.stroke();
            ctx.shadowBlur = 0;

            if (shimmer > 0.04 && !rm) {
              ctx.strokeStyle = rgbStr([255, 255, 255], Math.min(0.65, shimmer * 0.52) * segAlpha);
              ctx.lineWidth = 0.8 + shimmer * 0.55;
              ctx.beginPath();
              ctx.moveTo(a.x + ox, a.y + oy);
              ctx.lineTo(bx + ox, by + oy);
              ctx.stroke();
            }
          };

          if (isDouble) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const nx = (-dy / len) * 4.5;
            const ny = (dx / len) * 4.5;
            drawLine(nx, ny);
            drawLine(-nx, -ny);
          } else {
            drawLine(0, 0);
          }

          // Traveling energy pulse along each bond
          if (!rm && segAlpha > 0.8) {
            const pf = (t * (0.75 + bp * 0.45) + i * 0.31) % 1;
            const px = a.x + (b.x - a.x) * pf;
            const py = a.y + (b.y - a.y) * pf;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(px, py, 2.8 + bp * 1.6, 0, Math.PI * 2);
            ctx.fill();
          }

          // High-frequency shimmering glint sparkle along active bond
          if (!rm && shimmer > 0.04 && segAlpha > 0.55 && performanceMode !== 'low') {
            const glintFrac = (t * 1.45 + i * 0.41) % 1;
            const gx = a.x + (b.x - a.x) * glintFrac;
            const gy = a.y + (b.y - a.y) * glintFrac;
            const arm = 2.2 + shimmer * 3.8;
            ctx.strokeStyle = rgbStr([255, 255, 255], Math.min(0.85, shimmer * 0.78) * segAlpha);
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(gx - arm, gy);
            ctx.lineTo(gx + arm, gy);
            ctx.moveTo(gx, gy - arm);
            ctx.lineTo(gx, gy + arm);
            ctx.stroke();
          }
        }

        // Cross-bond diagonals for richer molecular geometry
        if (projectedNodes.length >= 4) {
          const a = projectedNodes[0];
          const c = projectedNodes[2];
          ctx.strokeStyle = rgbStr(curAccent, Math.min(0.55, (0.28 + smoothHigh * 0.16) * bondProgress));
          ctx.lineWidth = 1;
          ctx.setLineDash([5, 7]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(c.x, c.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();

        // Draw molecular constellation element nodes + glowing atomic badges
        for (const n of projectedNodes) {
          const r = (n.isHero ? 26 : 18) + bp * 6 + wordPulseRef.current * 4;
          const halo = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, r * 2.2);
          halo.addColorStop(0, rgbStr(n.col, (n.isHero ? 0.55 : 0.32) + bp * 0.25));
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = halo;
          ctx.fillRect(n.x - r * 2.2, n.y - r * 2.2, r * 4.4, r * 4.4);

          ctx.fillStyle = 'rgba(6, 7, 16, 0.88)';
          ctx.strokeStyle = n.isHero ? '#ffffff' : rgbStr(n.col, 0.85);
          ctx.lineWidth = n.isHero ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r * 0.72, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#ffffff';
          ctx.font = `700 ${n.isHero ? 14 : 11}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.fillText(n.el.symbol, n.x, n.y + 1);

          ctx.fillStyle = rgbStr(n.col, 0.9);
          ctx.font = '500 8px "JetBrains Mono", monospace';
          ctx.fillText(String(n.el.number), n.x, n.y - r * 0.4);
        }

        // Dissolving stardust particles from previous constellation
        for (let i = dust.length - 1; i >= 0; i--) {
          const dp = dust[i];
          dp.life += dt;
          if (dp.life >= dp.maxLife) {
            dust.splice(i, 1);
            continue;
          }
          dp.x += dp.vx * dt;
          dp.y += dp.vy * dt;
          dp.vx *= Math.exp(-1.8 * dt);
          dp.vy *= Math.exp(-1.8 * dt);
          const f = 1 - dp.life / dp.maxLife;
          ctx.fillStyle = rgbStr(dp.color, f * 0.72);
          ctx.beginPath();
          ctx.arc(dp.x, dp.y, dp.size * f, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      // ============== SHARED: BEAT-REACTIVE NUCLEUS HALO ==============
      const activeCol = getCategoryGlowRgb(primaryElementRef.current.category, curPrimary, curAccent);
      const haloBaseR = Math.min(w, h) * 0.145 + bp * 18 + wordPulseRef.current * 14;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.beginPath();
      if (rm || performanceMode === 'low') {
        ctx.arc(cx, cy, haloBaseR, 0, Math.PI * 2);
      } else {
        const pts = 72;
        for (let i = 0; i <= pts; i++) {
          const a = (i / pts) * Math.PI * 2;
          const ripple =
            Math.sin(a * 6 + t * 2.8) * (3 + bp * 8) +
            Math.cos(a * 12 - t * 3.6) * (1.5 + midE * 6);
          const rr = haloBaseR + ripple;
          const hx = cx + Math.cos(a) * rr;
          const hy = cy + Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
      }
      ctx.strokeStyle = rgbStr(activeCol, 0.28 + bp * 0.36 + wordPulseRef.current * 0.22);
      ctx.lineWidth = 1.6 + bp * 1.4;
      ctx.stroke();
      ctx.restore();

      rafId = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (!rafId && !hidden) {
        lastNow = performance.now();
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
      ro.disconnect();
    };
  }, [performanceMode]);

  const catRgb = useMemo(
    () => getCategoryGlowRgb(primaryElement.category, primaryRgbTarget, accentRgbTarget),
    [primaryElement.category, primaryRgbTarget, accentRgbTarget]
  );
  const catCss = `rgb(${catRgb[0]}, ${catRgb[1]}, ${catRgb[2]})`;
  const primaryCss = `rgb(${primaryRgbTarget[0]}, ${primaryRgbTarget[1]}, ${primaryRgbTarget[2]})`;

  const subModeOptions: Array<{ id: ElementsSubMode; label: string; icon: typeof Atom }> = [
    { id: 'quantum-reactor', label: 'Quantum Reactor', icon: Atom },
    { id: 'constellation-bond', label: 'Constellation Bond', icon: Share2 },
  ];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#030309] select-none">
      {/* Full-Viewport 60fps 3D Quantum Atomic & Molecular Constellation Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />

      {/* Sleek Inline Sub-Mode Toggle Pill (below TopModeBar) */}
      <div
        className={`absolute top-[74px] left-1/2 z-30 -translate-x-1/2 transition-opacity duration-300 ${
          hideHud ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'
        }`}
      >
        <div
          role="tablist"
          aria-label="Elements visualizer mode"
          className="inline-flex items-center gap-1 rounded-full border border-white/14 bg-[#070812]/78 p-1 shadow-[0_10px_32px_rgba(0,0,0,0.55)] backdrop-blur-xl"
        >
          {subModeOptions.map(({ id, label, icon: Icon }) => {
            const active = subMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubMode(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold tracking-wide transition-all cursor-pointer ${
                  active ? 'text-white shadow-sm' : 'text-white/55 hover:text-white/90'
                }`}
                style={
                  active
                    ? {
                        background: `linear-gradient(135deg, ${catCss}66, ${primaryCss}55)`,
                        boxShadow: `0 0 18px ${catCss}44, inset 0 1px 0 rgba(255,255,255,0.28)`,
                      }
                    : undefined
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Foreground Stage: Context Lines + Active Lyric (strict aspect-square badges) + Telemetry */}
      <div
        className={`pointer-events-none relative z-20 flex h-full w-full flex-col items-center justify-center px-6 sm:px-14 text-center transition-[padding] duration-300 ${
          hideHud ? 'pt-12 pb-16' : 'pt-24 pb-44'
        }`}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={`${track?.id ?? 'standby'}-${effectiveIdx}`}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0, transition: { duration: 0.08 } } : { opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.1 } }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="flex max-w-4xl flex-col items-center justify-center gap-3"
          >
            {/* Subtle Previous Lyric Line */}
            {prevText && (
              <button
                type="button"
                onClick={() => prevLineObj && seekToLine(prevLineObj.timeMs)}
                className={`pointer-events-auto max-w-2xl truncate text-sm sm:text-base font-medium text-white/26 transition-opacity hover:text-white/55 ${
                  prevLineObj ? 'cursor-pointer' : 'pointer-events-none'
                }`}
              >
                {prevText}
              </button>
            )}

            {/* Hero Square Element Badge when lyric has no Latin symbol match */}
            {fused.fallbackElement && (
              <div
                className="relative flex aspect-square h-20 w-20 min-h-20 max-h-20 min-w-20 max-w-20 shrink-0 grow-0 flex-col items-center justify-center overflow-hidden box-border whitespace-nowrap rounded-2xl border backdrop-blur-md"
                style={{
                  borderColor: catCss,
                  background: `linear-gradient(145deg, ${catCss}40, rgba(7,8,18,0.9))`,
                  boxShadow: `0 0 28px ${catCss}55, inset 0 1px 0 rgba(255,255,255,0.28)`,
                }}
              >
                <span className="pointer-events-none absolute top-1.5 left-2 font-mono text-[9px] font-semibold leading-none text-white/75 tabular-nums">
                  {fused.fallbackElement.number}
                </span>
                <span className="font-sans text-3xl font-extrabold leading-none tracking-tight text-white">
                  {fused.fallbackElement.symbol}
                </span>
                <span className="absolute inset-x-1.5 bottom-1.5 truncate text-center text-[8px] font-semibold uppercase leading-none tracking-wider text-white/75">
                  {fused.fallbackElement.name}
                </span>
              </div>
            )}

            {/* Razor-Sharp Active Lyric Line with Undistorted aspect-square Element Badges */}
            {activeText && (
              <div
                className="pointer-events-auto font-sans text-2xl sm:text-4xl md:text-[3rem] font-bold leading-[1.45] tracking-[-0.02em] text-white"
                style={{
                  textShadow: `0 2px 12px rgba(0,0,0,0.95), 0 0 28px ${catCss}55`,
                }}
                onClick={() => hasLyrics && seekToLine(lyrics!.lines[activeIndex]?.timeMs ?? null)}
              >
                {fused.wordSegments.map((word) => (
                  <span key={word.key} className="inline whitespace-pre-wrap">
                    {word.segments.map((seg, si) => {
                      if (seg.type === 'text') {
                        return <span key={si}>{seg.text}</span>;
                      }
                      const el = seg.element;
                      const badgeRgb = getCategoryGlowRgb(
                        el.category,
                        primaryRgbTarget,
                        accentRgbTarget
                      );
                      const badgeCss = `rgb(${badgeRgb[0]}, ${badgeRgb[1]}, ${badgeRgb[2]})`;
                      const isOneChar = seg.text.length === 1;
                      return (
                        <span
                          key={si}
                          className="relative mx-[0.09em] inline-flex aspect-square h-[1.48em] w-[1.48em] min-h-[1.48em] max-h-[1.48em] min-w-[1.48em] max-w-[1.48em] shrink-0 grow-0 -translate-y-[0.06em] flex-col items-center justify-center overflow-hidden box-border whitespace-nowrap rounded-xl border align-middle backdrop-blur-md"
                          style={{
                            borderColor: badgeCss,
                            background: `linear-gradient(145deg, rgba(${badgeRgb[0]},${badgeRgb[1]},${badgeRgb[2]},0.36), rgba(8,9,20,0.92))`,
                            boxShadow: `0 0 22px rgba(${badgeRgb[0]},${badgeRgb[1]},${badgeRgb[2]},0.58), inset 0 1px 0 rgba(255,255,255,0.34)`,
                            textShadow: 'none',
                          }}
                        >
                          <span className="pointer-events-none absolute top-[0.14em] left-[0.22em] font-mono text-[0.2em] font-semibold leading-none text-white/75 tabular-nums">
                            {el.number}
                          </span>
                          <span
                            className={`font-sans font-extrabold leading-none tracking-[-0.02em] text-white ${
                              isOneChar ? 'text-[0.72em]' : 'text-[0.6em]'
                            }`}
                          >
                            {seg.text}
                          </span>
                          <span className="absolute inset-x-[0.14em] bottom-[0.15em] truncate text-center font-sans text-[0.16em] font-semibold uppercase leading-none tracking-[0.06em] text-white/75">
                            {el.name}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                ))}
              </div>
            )}

            {/* Subtle Next Lyric Line */}
            {nextText && (
              <button
                type="button"
                onClick={() => nextLineObj && seekToLine(nextLineObj.timeMs)}
                className={`pointer-events-auto max-w-2xl truncate text-sm sm:text-base font-medium text-white/26 transition-opacity hover:text-white/55 ${
                  nextLineObj ? 'cursor-pointer' : 'pointer-events-none'
                }`}
              >
                {nextText}
              </button>
            )}

            {/* Minimal Sci-Fi Holographic Telemetry Pill */}
            <div
              className="mt-2 inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border border-white/12 bg-[#070812]/72 px-3.5 py-1.5 font-mono text-[10px] sm:text-[11px] tracking-[0.08em] text-white/75 backdrop-blur-md tabular-nums"
              style={{ boxShadow: `0 0 24px -8px ${catCss}66` }}
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: catCss, boxShadow: `0 0 8px ${catCss}` }}
              />
              <span className="text-white/90">{String(primaryElement.number).padStart(3, '0')}</span>
              <span className="text-white/30">·</span>
              <span className="font-bold text-white">{primaryElement.symbol}</span>
              <span className="text-white/30">·</span>
              <span className="uppercase">{primaryElement.name}</span>
              <span className="text-white/30">·</span>
              <span>{primaryElement.mass} u</span>
              <span className="text-white/30">·</span>
              <span style={{ color: catCss }}>{primaryElement.electronConfig}</span>
              <span className="hidden sm:inline text-white/30">·</span>
              <span className="hidden sm:inline text-[9px] uppercase tracking-[0.14em] text-white/45">
                {getCategoryLabel(primaryElement.category)}
              </span>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
});
