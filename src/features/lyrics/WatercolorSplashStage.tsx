import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Droplets } from 'lucide-react';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { getSongThemeProfile } from '@/utils/songThemeProfile';
import { hexToRgb } from '@/utils/starBeat';

interface WatercolorWash {
  cx: number;
  cy: number;
  baseR: number;
  poly: Array<{ x: number; y: number }>;
  scale: number;
  targetScale: number;
  growSpeed: number;
  alpha: number;
  colorIdx: number;
  rotation: number;
  isBloomHole: boolean;
  stamp?: HTMLCanvasElement;
  stampSize?: number;
}

function createWashStamp(
  baseR: number,
  poly: Array<{ x: number; y: number }>,
  rgb: readonly [number, number, number],
  alpha: number,
): { stamp: HTMLCanvasElement; stampSize: number } {
  const stampSize = Math.max(64, Math.ceil(baseR * 2.7));
  const pixelSize = Math.min(320, stampSize);
  const scaleRatio = pixelSize / stampSize;
  const stamp = document.createElement('canvas');
  stamp.width = pixelSize;
  stamp.height = pixelSize;
  const sCtx = stamp.getContext('2d');
  if (!sCtx) {
    return { stamp, stampSize };
  }

  const [r, g, b] = rgb;
  sCtx.save();
  sCtx.translate(pixelSize * 0.5, pixelSize * 0.5);
  sCtx.scale(scaleRatio, scaleRatio);

  const radGrad = sCtx.createRadialGradient(0, 0, baseR * 0.12, 0, 0, baseR * 1.32);
  radGrad.addColorStop(0, `rgba(${r},${g},${b},${Math.min(0.85, alpha * 0.95).toFixed(3)})`);
  radGrad.addColorStop(0.55, `rgba(${r},${g},${b},${Math.min(0.6, alpha * 0.48).toFixed(3)})`);
  radGrad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  sCtx.fillStyle = radGrad;
  sCtx.beginPath();
  sCtx.arc(0, 0, baseR * 1.32, 0, Math.PI * 2);
  sCtx.fill();

  for (let pass = 0; pass < 2; pass++) {
    drawSmoothCloudPath(sCtx, poly);
    sCtx.fillStyle = `rgba(${r},${g},${b},${(alpha * (pass === 0 ? 0.56 : 0.34)).toFixed(3)})`;
    sCtx.fill();
    sCtx.scale(0.9, 0.9);
    sCtx.rotate(0.16);
  }
  sCtx.restore();

  return { stamp, stampSize };
}

interface SplatterDot {
  x: number;
  y: number;
  r: number;
  alpha: number;
  colorIdx: number;
}

interface WhipStreak {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  alpha: number;
  colorIdx: number;
}

function buildOrganicCloud(seed: number, baseR: number): Array<{ x: number; y: number }> {
  let s = seed | 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let pts: Array<{ x: number; y: number; varR: number }> = [];
  const initCount = 12;
  for (let i = 0; i < initCount; i++) {
    const ang = (i / initCount) * Math.PI * 2;
    const r = baseR * (0.64 + rnd() * 0.62);
    pts.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r, varR: 0.2 + rnd() * 0.26 });
  }

  for (let pass = 0; pass < 2; pass++) {
    const next: Array<{ x: number; y: number; varR: number }> = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      next.push(a);
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const disp = (rnd() - 0.44) * len * a.varR * 2.0;
      next.push({
        x: mx + (-dy / len) * disp,
        y: my + (dx / len) * disp,
        varR: a.varR * 0.82,
      });
    }
    pts = next;
  }

  return pts.map((p) => ({ x: p.x, y: p.y }));
}

function drawSmoothCloudPath(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>) {
  if (pts.length < 3) return;
  const last = pts[pts.length - 1];
  const first = pts[0];
  ctx.beginPath();
  ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
  }
  ctx.closePath();
}

function createColdPressPaper(ctx: CanvasRenderingContext2D, baseHex: string, dark: boolean): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = baseHex;
  tctx.fillRect(0, 0, 160, 160);
  for (let i = 0; i < 1100; i++) {
    const x = (i * 79) % 160;
    const y = (i * 53) % 160;
    tctx.fillStyle = dark
      ? i % 2 === 0
        ? `rgba(255,255,255,${i % 5 === 0 ? 0.026 : 0.01})`
        : `rgba(0,0,0,${i % 4 === 0 ? 0.25 : 0.1})`
      : i % 2 === 0
        ? `rgba(128,108,82,${i % 5 === 0 ? 0.036 : 0.015})`
        : `rgba(255,255,255,${i % 4 === 0 ? 0.22 : 0.08})`;
    tctx.fillRect(x, y, 2, 1);
  }
  return ctx.createPattern(tile, 'repeat');
}

export const WatercolorSplashStage = memo(function WatercolorSplashStage() {
  const { lyrics, isLoading, track, activeIndex, seekToLine } = useSyncedLyricIndex();
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const mood = useCleflyricStore((s) => s.vibe.mood);
  const themePreset = useCleflyricStore((s) => s.settings.themePreset);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);

  const profile = useMemo(
    () => getSongThemeProfile(track?.id, vibeEnergy),
    [track?.id, vibeEnergy]
  );

  const resolvedMood = useMemo(() => {
    if (themePreset === 'red-black') return 'pop-party' as const;
    if (themePreset === 'party-prism') return 'party-prism' as const;
    if (themePreset === 'watercolor-classic') return 'default' as const;
    if (themePreset === 'auto') {
      if (mood === 'pop-party') {
        return profile.seed % 3 === 0 ? ('party-prism' as const) : ('pop-party' as const);
      }
      return mood;
    }
    return 'default' as const;
  }, [themePreset, mood, profile.seed]);

  // Measure lyric pacing so faster lyrics trigger faster, wider paint splashes
  const lyricSpeed = useMemo(() => {
    if (!lyrics || !lyrics.isSynced) return Math.min(2.0, Math.max(0.75, vibeEnergy));
    const cur = lyrics.lines[activeIndex]?.timeMs;
    const nxt = lyrics.lines[activeIndex + 1]?.timeMs;
    if (cur != null && nxt != null && nxt > cur) {
      const durSec = (nxt - cur) / 1000;
      const spd = 2.8 / Math.max(1.0, Math.min(6.0, durSec));
      return Math.min(2.4, Math.max(0.65, spd));
    }
    return Math.min(2.0, Math.max(0.75, vibeEnergy));
  }, [lyrics, activeIndex, vibeEnergy]);

  const isDarkMood =
    resolvedMood === 'pop-party' || resolvedMood === 'party-prism' || resolvedMood === 'sad';

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef(lyricSpeed);
  speedRef.current = lyricSpeed;
  const triggerSplashRef = useRef(true);
  const liveRef = useRef({
    trackId: track?.id,
    vibeEnergy,
    isPlaying,
    beatSync,
    reducedMotion,
    effectiveIntensity,
    primaryHex: palette.primary,
    accentHex: palette.accent,
  });
  liveRef.current = {
    trackId: track?.id,
    vibeEnergy,
    isPlaying,
    beatSync,
    reducedMotion,
    effectiveIntensity,
    primaryHex: palette.primary,
    accentHex: palette.accent,
  };

  useEffect(() => {
    triggerSplashRef.current = true;
  }, [activeIndex, track?.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1200;
    let h = canvas.clientHeight || 720;
    const dprScale = performanceMode === 'low' ? 0.5 : performanceMode === 'balanced' ? 0.62 : 0.72;
    let dpr = dprScale;

    const resize = () => {
      w = canvas.clientWidth || 1200;
      h = canvas.clientHeight || 720;
      dpr = dprScale;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const paperBaseHex =
      resolvedMood === 'pop-party'
        ? '#060102'
        : resolvedMood === 'party-prism'
          ? '#06030d'
          : resolvedMood === 'sad'
            ? '#0b1120'
            : '#faf7f1';
    const paperPattern = createColdPressPaper(ctx, paperBaseHex, isDarkMood);
    // Distinct translucent watercolor ink palettes driven by themePreset & song mood/genre
    const cols: Array<[number, number, number]> =
      resolvedMood === 'pop-party'
        ? [
            [239, 35, 60], // shiny crimson red
            [255, 24, 68], // bright ruby highlight
            [140, 10, 28], // deep velvet blood-red
            [14, 2, 5], // obsidian black ink contrast
          ]
        : resolvedMood === 'party-prism'
          ? [
              [56, 189, 248], // sky blue
              [236, 72, 153], // electric pink
              [168, 85, 247], // vivid purple
              [239, 35, 60], // touch of crimson red
            ]
          : resolvedMood === 'sad'
            ? [
                [56, 189, 248], // rain sapphire
                [129, 140, 248], // melancholy indigo
                [30, 64, 175], // deep storm blue
              ]
            : resolvedMood === 'romantic'
              ? [
                  [74, 34, 134], // deep plum indigo
                  [225, 29, 72], // velvet rose wine
                  [251, 113, 133], // blush rose
                ]
              : profile.watercolorVariant === 'sunset-bleed'
                ? [
                    [74, 34, 134],
                    hexToRgb(palette.secondary, [202, 34, 108]),
                    hexToRgb(palette.accent, [224, 102, 42]),
                  ]
                : profile.watercolorVariant === 'prism-wash'
                  ? [
                      [34, 52, 136],
                      hexToRgb(palette.accent, [14, 162, 186]),
                      hexToRgb(palette.secondary, [134, 48, 168]),
                    ]
                  : [
                      [56, 36, 138],
                      hexToRgb(palette.secondary, [186, 38, 128]),
                      hexToRgb(palette.accent, [18, 164, 198]),
                    ];

    const washes: WatercolorWash[] = [];
    const splatters: SplatterDot[] = [];
    const whips: WhipStreak[] = [];
    let splashCounter = profile.seed % 1000;

    const spawnLyricSplash = (spd: number) => {
      const baseDim = Math.min(w, h);
      const batch = 4;
      for (let i = 0; i < batch; i++) {
        splashCounter += 19;
        const spreadX = (Math.random() - 0.5) * w * 0.44;
        const spreadY = (Math.random() - 0.5) * h * 0.28;
        const r = baseDim * (0.21 + (i % 3) * 0.065);
        const pickColIdx = () => {
          if (cols.length <= 3) return (splashCounter + i) % cols.length;
          // 4th color (obsidian contrast in red-black, touch of red in party-prism) appears ~20% of the time
          return (splashCounter + i) % 5 === 0 ? 3 : (splashCounter + i) % 3;
        };
        const poly = buildOrganicCloud(splashCounter, r);
        const colorIdx = pickColIdx();
        const alpha = resolvedMood === 'pop-party' ? 0.32 : resolvedMood === 'party-prism' ? 0.28 : 0.24;
        const { stamp, stampSize } = createWashStamp(r, poly, cols[colorIdx], alpha);
        washes.push({
          cx: w * 0.5 + spreadX,
          cy: h * 0.5 + spreadY,
          baseR: r,
          poly,
          scale: reducedMotion ? 1 : 0.42,
          targetScale: 1.0 + Math.random() * 0.32,
          growSpeed: 0.72 + spd * 0.72,
          alpha,
          colorIdx,
          rotation: Math.random() * Math.PI * 2,
          isBloomHole: i === 3 && Math.random() > 0.35,
          stamp,
          stampSize,
        });
      }
      if (washes.length > (performanceMode === 'low' ? 7 : 12)) {
        washes.splice(0, washes.length - (performanceMode === 'low' ? 7 : 12));
      }

      // Crisp radial paint droplets & fine mist reacting to lyric speed
      const dotCount = Math.round(18 + spd * 14);
      for (let k = 0; k < dotCount; k++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = baseDim * (0.26 + Math.random() * 0.42);
        splatters.push({
          x: w * 0.5 + Math.cos(ang) * dist * 1.42,
          y: h * 0.5 + Math.sin(ang) * dist * 0.92,
          r: 1.0 + Math.pow(Math.random(), 2.3) * 4.8,
          alpha: 0.48 + Math.random() * 0.44,
          colorIdx: cols.length > 3 && k % 5 === 0 ? 3 : k % 3,
        });
      }
      if (splatters.length > 65) {
        splatters.splice(0, splatters.length - 65);
      }

      // Painterly bristle flicks whipping off edges of the wet wash
      const whipCount = Math.round(2 + spd * 2);
      for (let q = 0; q < whipCount; q++) {
        const ang = (Math.random() > 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.1;
        const d1 = baseDim * (0.3 + Math.random() * 0.14);
        const d2 = d1 + baseDim * (0.1 + spd * 0.08);
        whips.push({
          x1: w * 0.5 + Math.cos(ang) * d1 * 1.35,
          y1: h * 0.5 + Math.sin(ang) * d1 * 0.85,
          x2: w * 0.5 + Math.cos(ang + (Math.random() - 0.5) * 0.12) * d2 * 1.42,
          y2: h * 0.5 + Math.sin(ang + (Math.random() - 0.5) * 0.12) * d2 * 0.9,
          width: 0.8 + Math.random() * 1.8,
          alpha: 0.4 + Math.random() * 0.35,
          colorIdx: cols.length > 3 && q % 4 === 0 ? 3 : q % 3,
        });
      }
      if (whips.length > 26) {
        whips.splice(0, whips.length - 26);
      }
    };

    const maxWashes = performanceMode === 'low' ? 7 : 12;

    const spawnBeatBloomWash = (usePrimary: boolean, primaryHex: string, accentHex: string) => {
      splashCounter += 31;
      const baseDim = Math.min(w, h);
      const r = baseDim * (0.24 + Math.random() * 0.1);
      const spreadX = (Math.random() - 0.5) * w * 0.52;
      const spreadY = (Math.random() - 0.5) * h * 0.34;
      const rgb = hexToRgb(usePrimary ? primaryHex : accentHex, cols[0]);
      const poly = buildOrganicCloud(splashCounter, r);
      const alpha = isDarkMood ? 0.16 : 0.13;
      const { stamp, stampSize } = createWashStamp(r, poly, rgb, alpha);
      washes.push({
        cx: w * 0.5 + spreadX,
        cy: h * 0.5 + spreadY,
        baseR: r,
        poly,
        scale: 0.48,
        targetScale: 1.08 + Math.random() * 0.26,
        growSpeed: 0.85,
        alpha,
        colorIdx: usePrimary ? 0 : Math.min(cols.length - 1, 2),
        rotation: Math.random() * Math.PI * 2,
        isBloomHole: false,
        stamp,
        stampSize,
      });
      if (washes.length > maxWashes) {
        washes.splice(0, washes.length - maxWashes);
      }
    };

    // Anchor a deep wet centerpiece splash so lyrics always stay crisp
    const anchorR = Math.min(w, h) * 0.36;
    const anchorPoly = buildOrganicCloud(profile.seed + 7, anchorR);
    const anchorAlpha = isDarkMood ? 0.34 : 0.18;
    const anchorStamp = createWashStamp(anchorR, anchorPoly, cols[0], anchorAlpha);
    washes.push({
      cx: w * 0.5,
      cy: h * 0.5,
      baseR: anchorR,
      poly: anchorPoly,
      scale: 1,
      targetScale: 1.04,
      growSpeed: 0.6,
      alpha: anchorAlpha,
      colorIdx: 0,
      rotation: 0.15,
      isBloomHole: false,
      stamp: anchorStamp.stamp,
      stampSize: anchorStamp.stampSize,
    });
    spawnLyricSplash(1.1);
    spawnLyricSplash(1.0);

    let rafId = 0;
    let lastNow = performance.now();
    let t = 0;
    let smoothBass = 0;
    let smoothBloom = 0;
    let lastBeatIdx = -999;
    let lastDownbeatWashAt = 0;
    let usePrimaryNext = true;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const spd = speedRef.current;

      const {
        trackId: curTrackId,
        vibeEnergy: curVibeEnergy,
        isPlaying: curIsPlaying,
        beatSync: curBeatSync,
        reducedMotion: curReducedMotion,
        effectiveIntensity: curEffectiveIntensity,
        primaryHex: curPrimaryHex,
        accentHex: curAccentHex,
      } = liveRef.current;

      if (triggerSplashRef.current) {
        triggerSplashRef.current = false;
        spawnLyricSplash(spd);
      }

      const audio = curBeatSync
        ? audioEngine.sample(dt, curVibeEnergy, curTrackId, curIsPlaying)
        : null;
      const reactive = curBeatSync && !curReducedMotion && curIsPlaying;
      const intensityScale = curReducedMotion
        ? 0
        : Math.min(1.5, Math.max(0.25, curEffectiveIntensity));

      const bassTarget = reactive && audio ? Math.min(1.2, audio.bass * intensityScale) : 0;
      const bassRate = bassTarget > smoothBass ? 8.0 : 3.6;
      smoothBass += (bassTarget - smoothBass) * (1 - Math.exp(-dt * bassRate));

      if (reactive && audio) {
        if (audio.beatHit && audio.beatIndex !== lastBeatIdx) {
          lastBeatIdx = audio.beatIndex;
          if (audio.isBarDownbeat) {
            smoothBloom = Math.min(1, Math.max(smoothBloom, 0.92 * intensityScale));
            if (now - lastDownbeatWashAt > 1800) {
              lastDownbeatWashAt = now;
              spawnBeatBloomWash(usePrimaryNext, curPrimaryHex, curAccentHex);
              usePrimaryNext = !usePrimaryNext;
            }
          } else {
            smoothBloom = Math.min(
              1,
              Math.max(smoothBloom, (0.48 + smoothBass * 0.32) * intensityScale)
            );
          }
        }
        smoothBloom *= Math.exp(-dt * 2.5);
        if (smoothBloom < 0.002) smoothBloom = 0;
      } else {
        smoothBloom = 0;
      }

      // Update CSS variables directly in rAF (zero per-frame React re-renders)
      const stageEl = stageRef.current;
      if (stageEl) {
        const clampedBass = Math.min(1, smoothBass);
        stageEl.style.setProperty('--wc-bloom', smoothBloom.toFixed(3));
        stageEl.style.setProperty('--wc-bass', clampedBass.toFixed(3));
        stageEl.style.setProperty(
          '--wc-bleed-scale',
          (1 + smoothBloom * 0.055 + clampedBass * 0.025).toFixed(4)
        );
      }

      t += dt * (curReducedMotion ? 0.1 : 0.45 * spd * Math.max(0.25, intensityScale));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = paperPattern || paperBaseHex;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = isDarkMood ? 'screen' : 'multiply';

      // Draw soft diffused wet watercolor clouds & organic blotches (pre-rendered stamps)
      for (const wash of washes) {
        wash.scale += (wash.targetScale - wash.scale) * Math.min(1, dt * wash.growSpeed);
        if (!wash.stamp || !wash.stampSize) {
          continue;
        }
        const s = wash.scale * (1 + smoothBloom * 0.065 + smoothBass * 0.032);
        const isBlackContrast = resolvedMood === 'pop-party' && wash.colorIdx === 3;
        const drawX = wash.cx + Math.sin(t + wash.rotation) * 5;
        const drawY = wash.cy + Math.cos(t * 0.8 + wash.rotation) * 4;
        const half = wash.stampSize * 0.5;

        ctx.save();
        if (isBlackContrast) {
          ctx.globalCompositeOperation = 'source-over';
        }
        const baseAlpha = isDarkMood ? 0.82 : 0.84;
        ctx.globalAlpha = Math.min(1, baseAlpha + smoothBloom * 0.18);
        ctx.translate(drawX, drawY);
        ctx.rotate(wash.rotation);
        ctx.scale(s, s * 0.84);
        ctx.drawImage(wash.stamp, -half, -half, wash.stampSize, wash.stampSize);
        ctx.restore();
      }

      // Salt-bloom inner texture pockets (subtle dappled cotton paper highlights)
      ctx.globalCompositeOperation = isDarkMood ? 'source-over' : 'screen';
      for (const wash of washes) {
        if (!wash.isBloomHole) continue;
        const grad = ctx.createRadialGradient(wash.cx, wash.cy, 0, wash.cx, wash.cy, wash.baseR * 0.55);
        grad.addColorStop(0, isDarkMood ? 'rgba(255, 255, 255, 0.08)' : 'rgba(250, 245, 240, 0.24)');
        grad.addColorStop(0.65, isDarkMood ? 'rgba(255, 255, 255, 0.03)' : 'rgba(250, 245, 240, 0.08)');
        grad.addColorStop(1, 'rgba(250, 245, 240, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(wash.cx, wash.cy, wash.baseR * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp radial bristle streaks & splatter ink droplets
      ctx.globalCompositeOperation = isDarkMood ? 'screen' : 'multiply';
      for (const wh of whips) {
        const [r, g, b] = cols[wh.colorIdx];
        ctx.strokeStyle = `rgba(${r},${g},${b},${wh.alpha.toFixed(3)})`;
        ctx.lineWidth = wh.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(wh.x1, wh.y1);
        ctx.lineTo(wh.x2, wh.y2);
        ctx.stroke();
      }

      for (const sp of splatters) {
        const [r, g, b] = cols[sp.colorIdx];
        ctx.fillStyle = `rgba(${r},${g},${b},${sp.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * (1 + smoothBloom * 0.12 + smoothBass * 0.08), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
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
  }, [palette.primary, palette.secondary, palette.accent, resolvedMood, isDarkMood, track?.id, reducedMotion, performanceMode, profile]);

  const activeLine = lyrics?.lines[activeIndex];

  const containerBgClass =
    resolvedMood === 'pop-party'
      ? 'bg-[#060102]'
      : resolvedMood === 'party-prism'
        ? 'bg-[#06030d]'
        : resolvedMood === 'sad'
          ? 'bg-[#0b1120]'
          : 'bg-[#faf7f1]';

  const primaryGlow = palette.primary || '#8b5cf6';
  const accentGlow = palette.accent || '#ec4899';

  return (
    <div
      ref={stageRef}
      style={
        {
          '--wc-bloom': '0',
          '--wc-bass': '0',
          '--wc-bleed-scale': '1',
        } as CSSProperties
      }
      className={`relative h-full w-full overflow-hidden ${containerBgClass} select-none transition-colors duration-700`}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />

      {/* Organic paper-edge glow modulated softly on bass via CSS variable */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[5] will-change-[opacity]"
        style={{
          opacity: reducedMotion ? 0.18 : 'calc(0.14 + var(--wc-bass, 0) * 0.34)',
          boxShadow: `inset 0 0 110px ${primaryGlow}55, inset 0 0 175px ${accentGlow}40`,
          background: isDarkMood
            ? `radial-gradient(ellipse 82% 78% at 50% 50%, transparent 56%, ${primaryGlow}28 100%)`
            : `radial-gradient(ellipse 82% 78% at 50% 50%, transparent 58%, ${accentGlow}24 100%)`,
        }}
      />

      <div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6 sm:px-14 text-center">
        {!track ? null : isLoading ? (
          <div
            className={`flex flex-col items-center gap-3 rounded-2xl border px-6 py-4 backdrop-blur-sm ${
              isDarkMood
                ? 'border-white/15 bg-indigo-950/45 text-white'
                : 'border-[#1b1430]/12 bg-[#faf7f1]/82 text-[#1b1430]'
            }`}
          >
            <Droplets className={`h-7 w-7 ${isDarkMood ? 'text-rose-200' : 'text-indigo-700'}`} />
            <p className="text-xs uppercase tracking-[0.28em]">Mixing pigments...</p>
          </div>
        ) : !lyrics || lyrics.lines.length === 0 ? (
          <div className="relative px-6 py-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-10 -inset-y-6 -z-10 rounded-full blur-2xl"
              style={{
                background: isDarkMood
                  ? 'radial-gradient(ellipse at center, rgba(6,4,14,0.52) 0%, transparent 72%)'
                  : 'radial-gradient(ellipse at center, rgba(250,247,241,0.62) 0%, transparent 72%)',
              }}
            />
            <p
              style={{
                fontFamily: "'Dancing Script', 'Kalam', 'Caveat', cursive",
                textShadow: isDarkMood
                  ? `0 6px 26px rgba(4,2,12,0.92), 0 0 36px ${primaryGlow}55`
                  : '0 2px 18px rgba(250,247,241,0.92), 0 1px 2px rgba(22,16,38,0.16)',
              }}
              className={`text-4xl sm:text-6xl font-bold leading-[1.3] ${
                isDarkMood ? 'text-white' : 'text-[#161026]'
              }`}
            >
              {track.title}
            </p>
            <p
              className={`mt-2 text-sm font-medium ${
                isDarkMood
                  ? 'text-white/90 drop-shadow-[0_2px_10px_rgba(24,14,62,0.8)]'
                  : 'text-[#31244d]'
              }`}
            >
              {track.artist}
            </p>
          </div>
        ) : (
          <div className="relative flex w-full max-w-4xl flex-col items-center justify-center">
            {/* Soft ink-bleed aura behind active lyric reacting gently to beats/downbeats */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-12 -inset-y-10 -z-10 rounded-full blur-3xl will-change-[transform,opacity]"
              style={{
                transform: 'scale(var(--wc-bleed-scale, 1))',
                opacity: reducedMotion ? 0.28 : 'calc(0.28 + var(--wc-bloom, 0) * 0.32)',
                background: `radial-gradient(ellipse at center, ${primaryGlow}66 0%, ${accentGlow}44 45%, transparent 74%)`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-10 -inset-y-6 -z-10 rounded-full blur-xl"
              style={{
                background: isDarkMood
                  ? 'radial-gradient(ellipse at center, rgba(6,4,14,0.52) 0%, rgba(6,4,14,0.22) 50%, transparent 76%)'
                  : 'radial-gradient(ellipse at center, rgba(250,247,241,0.62) 0%, rgba(250,247,241,0.28) 52%, transparent 78%)',
              }}
            />
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={`wc-${track.id}-${activeIndex}`}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12, rotate: -1.0 }}
                animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
                exit={reducedMotion ? { opacity: 0, transition: { duration: 0.08 } } : { opacity: 0, scale: 1.02, y: -10, transition: { duration: 0.11 } }}
                transition={{
                  duration: Math.max(0.14, 0.22 / lyricSpeed),
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="relative z-10"
              >
                <motion.button
                  type="button"
                  onClick={() => seekToLine(activeLine?.timeMs ?? null)}
                  animate={
                    reducedMotion
                      ? undefined
                      : {
                          y: [0, -8, 0, 6, 0],
                          rotate: [-0.6, 0.7, -0.35, 0.5, -0.6],
                          scale: [1, 1.02, 1, 0.99, 1],
                        }
                  }
                  transition={
                    reducedMotion
                      ? undefined
                      : {
                          duration: 6.2,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }
                  }
                  style={{
                    fontFamily: "'Dancing Script', 'Kalam', 'Caveat', cursive",
                    textShadow: isDarkMood
                      ? `0 6px 26px rgba(4,2,12,0.92), 0 0 36px ${primaryGlow}55`
                      : '0 2px 18px rgba(250,247,241,0.92), 0 1px 2px rgba(22,16,38,0.16)',
                  }}
                  className={`max-w-3xl cursor-pointer border-0 bg-transparent px-4 py-3 text-4xl sm:text-6xl md:text-[4.25rem] font-bold leading-[1.3] will-change-transform focus:outline-none ${
                    isDarkMood ? 'text-white' : 'text-[#161026]'
                  }`}
                >
                  {activeLine?.text || track.title}
                </motion.button>
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
});
