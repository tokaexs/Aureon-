import { memo, useEffect, useMemo, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { getSongThemeProfile } from '@/utils/songThemeProfile';
import { hexToRgb } from '@/utils/starBeat';

type RibbonMode = 'river' | 'vortex' | 'supernova' | 'helix';
const RIBBON_MODES: RibbonMode[] = ['river', 'vortex', 'supernova', 'helix'];

interface AmbientParticle {
  u: number;
  vOffset: number;
  speed: number;
  size: number;
  alpha: number;
  phase: number;
  ribbon: number;
  colorSlot: 0 | 1 | 2;
}

interface TextParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  active: boolean;
  size: number;
  phase: number;
  assembleDelay: number;
  colorSlot: 0 | 1 | 2;
}

interface ShockwaveRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  speed: number;
  alpha: number;
  lineW: number;
  colorSlot: 0 | 1 | 2;
  chromatic: boolean;
}

interface LightningBolt {
  pts: Array<{ x: number; y: number }>;
  life: number;
  maxLife: number;
  colorSlot: 0 | 1 | 2;
  width: number;
}

interface WarpStar {
  x: number;
  y: number;
  z: number;
  pz: number;
  colorSlot: 0 | 1 | 2;
}

interface SparkBurst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  colorSlot: 0 | 1 | 2;
}

interface AmbientRipple {
  r: number;
  maxR: number;
  strength: number;
  bandWidth: number;
}

interface ShootingComet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  tailLen: number;
  colorSlot: 0 | 1 | 2;
}

function splitLyricLines(upper: string): string[] {
  const words = upper.split(/\s+/).filter(Boolean);
  if (words.length >= 4 || (words.length >= 2 && upper.length > 16)) {
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  return [upper];
}

function sampleTextTargets(
  text: string,
  stageW: number,
  stageH: number,
  maxTargets: number
): Array<{ x: number; y: number }> {
  if (!text.trim() || stageW < 120 || stageH < 120) return [];
  const off = document.createElement('canvas');
  const cw = Math.min(1100, Math.round(stageW * 0.8));
  const ch = Math.min(340, Math.round(stageH * 0.48));
  off.width = cw;
  off.height = ch;
  const octx = off.getContext('2d');
  if (!octx) return [];

  const lines = splitLyricLines(text.toUpperCase());
  const maxLen = Math.max(8, ...lines.map((l) => l.length));
  let fontSize = Math.min(78, Math.max(34, Math.round(cw / (maxLen * 0.62))));
  fontSize = Math.min(fontSize, Math.round(ch / (lines.length * 1.38)));

  octx.clearRect(0, 0, cw, ch);
  octx.fillStyle = '#ffffff';
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.font = `600 ${fontSize}px "Syne", "Plus Jakarta Sans", sans-serif`;

  const lineGap = fontSize * 1.1;
  const startY = ch * 0.5 - ((lines.length - 1) * lineGap) / 2;
  lines.forEach((line, idx) => {
    octx.fillText(line, cw * 0.5, startY + idx * lineGap, cw * 0.94);
  });

  const img = octx.getImageData(0, 0, cw, ch).data;
  const step = Math.max(2, Math.round(Math.sqrt((cw * ch) / (maxTargets * 3.8))));
  const raw: Array<{ x: number; y: number }> = [];
  const offsetX = (stageW - cw) * 0.5;
  const offsetY = (stageH - ch) * 0.5;

  for (let y = 0; y < ch; y += step) {
    for (let x = 0; x < cw; x += step) {
      const a = img[(y * cw + x) * 4 + 3];
      if (a > 105) {
        raw.push({ x: offsetX + x, y: offsetY + y });
      }
    }
  }

  if (raw.length <= maxTargets) return raw;
  const out: Array<{ x: number; y: number }> = [];
  const stride = raw.length / maxTargets;
  for (let i = 0; i < maxTargets; i++) {
    out.push(raw[Math.floor(i * stride)]);
  }
  return out;
}

function getRibbonPoint(
  u: number,
  ribbon: number,
  vOffset: number,
  t: number,
  w: number,
  h: number,
  variant: RibbonMode,
  flowAngle: number
): { x: number; y: number } {
  const cx = w * 0.5;
  const cy = h * 0.5;

  if (variant === 'vortex') {
    const ang = u * Math.PI * 4 + t * (0.34 + ribbon * 0.06) + ribbon * 1.57;
    const rad = Math.min(w, h) * (0.12 + u * 0.44) + vOffset * 0.85;
    return {
      x: cx + Math.cos(ang) * rad * 1.32,
      y: cy + Math.sin(ang) * rad * 0.82,
    };
  }

  if (variant === 'supernova') {
    const baseAng = ribbon * 1.57 + flowAngle + u * 1.45 + Math.sin(t * 0.45 + ribbon) * 0.4;
    const dist = u * Math.max(w, h) * 0.64;
    const perp = Math.sin(u * 6.5 - t * 0.85 + ribbon) * 32 + vOffset;
    return {
      x: cx + Math.cos(baseAng) * dist - Math.sin(baseAng) * perp,
      y: cy + Math.sin(baseAng) * dist + Math.cos(baseAng) * perp,
    };
  }

  if (variant === 'helix') {
    const strand = ribbon % 2 === 0 ? 0 : Math.PI;
    const x = (u - 0.08) * w * 1.16;
    const phase = u * Math.PI * 4.5 + t * 0.95 + strand;
    const amp = h * (0.2 + (ribbon >= 2 ? 0.08 : 0));
    const y = cy + Math.sin(phase) * amp + vOffset * 0.55;
    const depth = Math.cos(phase) * 28;
    return {
      x: x + depth * 0.45,
      y: y + Math.sin(t * 0.5 + ribbon) * 18,
    };
  }

  // Flowing diagonal & sinusoidal cosmic stardust rivers
  const x = (u - 0.08) * w * 1.16;
  const waveA = Math.sin(u * 4.4 + t * (0.38 + ribbon * 0.06) + ribbon * 1.35) * (h * 0.17);
  const waveB = Math.cos(u * 2.5 - t * 0.32 + ribbon * 0.9) * (h * 0.11);
  const slope = (ribbon % 2 === 0 ? -0.32 : 0.24) * (u - 0.5) * h;
  const bandCenter = h * (0.22 + (ribbon % 4) * 0.18);
  return {
    x: x + Math.sin(u * 5 + t * 0.42 + ribbon) * 16,
    y: bandCenter + slope + waveA + waveB + vOffset,
  };
}

function buildLightningPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  depth: number,
  displace: number
): Array<{ x: number; y: number }> {
  if (depth <= 0) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }
  const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * displace;
  const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * displace;
  const left = buildLightningPath(x1, y1, mx, my, depth - 1, displace * 0.54);
  const right = buildLightningPath(mx, my, x2, y2, depth - 1, displace * 0.54);
  return left.slice(0, -1).concat(right);
}

export const ParticleDissolveStage = memo(function ParticleDissolveStage() {
  const { lyrics, isLoading, track, activeIndex } = useSyncedLyricIndex();
  const palette = useCleflyricStore((s) => s.palette);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const particleDensity = useCleflyricStore((s) => s.particleDensity);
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

  // ONLY the currently playing lyric — no before/after lyrics
  const activeLine = lyrics?.lines[activeIndex];
  const displayPhrase = activeLine?.text || (track ? track.title : '');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phraseRef = useRef(displayPhrase);
  phraseRef.current = displayPhrase;
  const targetDirtyRef = useRef(true);
  const dissolveCycleRef = useRef(0);
  const lyricChangePulseRef = useRef(false);

  const liveRef = useRef({
    trackId: track?.id,
    hasTrack: Boolean(track),
    vibeEnergy,
    isPlaying,
    beatSync,
    reducedMotion,
    effectiveIntensity,
    primaryHex: palette.primary,
    accentHex: palette.accent,
    flowAngle: profile.flowAngle,
    particleVariant: profile.particleVariant,
  });
  liveRef.current = {
    trackId: track?.id,
    hasTrack: Boolean(track),
    vibeEnergy,
    isPlaying,
    beatSync,
    reducedMotion,
    effectiveIntensity,
    primaryHex: palette.primary,
    accentHex: palette.accent,
    flowAngle: profile.flowAngle,
    particleVariant: profile.particleVariant,
  };

  useEffect(() => {
    targetDirtyRef.current = true;
    dissolveCycleRef.current += 1;
    lyricChangePulseRef.current = true;
  }, [displayPhrase, track?.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1200;
    let h = canvas.clientHeight || 720;
    const dprCap = performanceMode === 'low' ? 1 : performanceMode === 'balanced' ? 1.25 : 1.5;
    let dpr = Math.min(window.devicePixelRatio || 1, dprCap);

    const resize = () => {
      w = canvas.clientWidth || 1200;
      h = canvas.clientHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      targetDirtyRef.current = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const perfScale = performanceMode === 'low' ? 0.5 : performanceMode === 'balanced' ? 0.78 : 1;
    const density = Math.min(1.5, Math.max(0.4, particleDensity * perfScale));
    const ambientCount = Math.round(1050 * density);
    const textPoolCount = Math.round(2300 * density);
    const warpCount = Math.round(75 * density);

    const ambient: AmbientParticle[] = Array.from({ length: ambientCount }, (_, i) => {
      const g = (Math.random() + Math.random() + Math.random() - 1.5) * 0.85;
      const ribbon = i % 4;
      const spread = ribbon === 3 ? 165 : 58;
      return {
        u: Math.random(),
        vOffset: g * spread,
        speed: 0.032 + (i % 5) * 0.008 + Math.random() * 0.012,
        size: 0.5 + Math.pow(Math.random(), 2.4) * 1.45,
        alpha: 0.14 + Math.random() * 0.38,
        phase: Math.random() * Math.PI * 2,
        ribbon,
        colorSlot: (i % 3) as 0 | 1 | 2,
      };
    });

    const textPool: TextParticle[] = Array.from({ length: textPoolCount }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 90,
      vy: (Math.random() - 0.5) * 60,
      tx: w * 0.5,
      ty: h * 0.5,
      active: false,
      size: 0.78 + (i % 3) * 0.18,
      phase: Math.random() * Math.PI * 2,
      assembleDelay: 0,
      colorSlot: (i % 3) as 0 | 1 | 2,
    }));

    // 3D Hyperspace Warp Star-Streaks
    const warpStars: WarpStar[] = Array.from({ length: warpCount }, (_, i) => {
      const z = 0.08 + Math.random() * 0.92;
      return {
        x: (Math.random() - 0.5) * 2.2,
        y: (Math.random() - 0.5) * 2.2,
        z,
        pz: z,
        colorSlot: (i % 3) as 0 | 1 | 2,
      };
    });

    const shockwaves: ShockwaveRing[] = [];
    const ambientRipples: AmbientRipple[] = [];
    const bolts: LightningBolt[] = [];
    const sparks: SparkBurst[] = [];
    const comets: ShootingComet[] = [];
    const glowPts: Array<{
      x: number;
      y: number;
      r: number;
      g: number;
      b: number;
      size: number;
      strength: number;
    }> = [];

    // Luminous cosmic stardust palette tuned to track accent/primary + starlight ice
    const computeTargetCols = (
      hasTrack: boolean,
      primaryHex: string,
      accentHex: string
    ): Array<[number, number, number]> => {
      const accentRgb = hasTrack ? hexToRgb(accentHex, [56, 210, 248]) : [56, 210, 248];
      const primaryRgb = hasTrack ? hexToRgb(primaryHex, [129, 98, 248]) : [129, 98, 248];
      return [
        [
          Math.round(accentRgb[0] * 0.5 + 56 * 0.5),
          Math.round(accentRgb[1] * 0.5 + 216 * 0.5),
          Math.round(accentRgb[2] * 0.5 + 252 * 0.5),
        ],
        [
          Math.round(primaryRgb[0] * 0.6 + 168 * 0.4),
          Math.round(primaryRgb[1] * 0.6 + 96 * 0.4),
          Math.round(primaryRgb[2] * 0.6 + 248 * 0.4),
        ],
        [226, 242, 255],
      ];
    };

    const cols = computeTargetCols(
      liveRef.current.hasTrack,
      liveRef.current.primaryHex,
      liveRef.current.accentHex
    );

    const spawnShockwave = (x: number, y: number, chromatic: boolean, big = false) => {
      if (reducedMotion || shockwaves.length >= 4) return;
      shockwaves.push({
        x,
        y,
        r: big ? 28 : 18,
        maxR: Math.max(w, h) * (big ? 0.58 : 0.4),
        speed: big ? 420 : 320,
        alpha: big ? 0.28 : 0.16,
        lineW: big ? 1.5 : 1.0,
        colorSlot: (Math.floor(Math.random() * 3) as 0 | 1 | 2),
        chromatic,
      });
    };

    const spawnAmbientRipple = (strength: number) => {
      if (reducedMotion || ambientRipples.length >= 3) return;
      ambientRipples.push({
        r: 16,
        maxR: Math.hypot(w, h) * 0.58,
        strength: Math.min(1.15, Math.max(0.15, strength)),
        bandWidth: Math.min(w, h) * 0.11,
      });
    };

    const spawnLightning = (cx: number, cy: number) => {
      if (reducedMotion || bolts.length >= 2) return;
      const angA = Math.random() * Math.PI * 2;
      const angB = angA + Math.PI * (0.35 + Math.random() * 0.55);
      const radA = Math.min(w, h) * (0.2 + Math.random() * 0.22);
      const radB = Math.min(w, h) * (0.28 + Math.random() * 0.26);
      const x1 = cx + Math.cos(angA) * radA;
      const y1 = cy + Math.sin(angA) * radA;
      const x2 = cx + Math.cos(angB) * radB;
      const y2 = cy + Math.sin(angB) * radB;
      bolts.push({
        pts: buildLightningPath(x1, y1, x2, y2, 4, 52),
        life: 0,
        maxLife: 0.14 + Math.random() * 0.12,
        colorSlot: (Math.floor(Math.random() * 3) as 0 | 1 | 2),
        width: 0.7 + Math.random() * 0.3,
      });
    };

    const spawnSparkBurst = (cx: number, cy: number, count: number, power = 1) => {
      if (reducedMotion) return;
      const cap = Math.round(90 * Math.min(1.3, Math.max(0.5, density)));
      const scaledCount = Math.max(4, Math.round(count * density));
      const slotBase = Math.floor(Math.random() * 3);
      for (let i = 0; i < scaledCount && sparks.length < cap; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (90 + Math.random() * 240) * power;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0,
          maxLife: 0.4 + Math.random() * 0.45,
          size: 0.8 + Math.random() * 1.0,
          colorSlot: (((slotBase + (i % 2)) % 3) as 0 | 1 | 2),
        });
      }
    };

    const spawnComet = () => {
      if (reducedMotion || comets.length >= 2) return;
      const fromLeft = Math.random() < 0.5;
      const startX = fromLeft ? -60 : w + 60;
      const startY = Math.random() * h * 0.65;
      const speed = 520 + Math.random() * 360;
      const angle = fromLeft ? 0.18 + Math.random() * 0.3 : Math.PI - (0.18 + Math.random() * 0.3);
      comets.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 1.4 + Math.random() * 0.6,
        tailLen: 75 + Math.random() * 60,
        colorSlot: (Math.floor(Math.random() * 3) as 0 | 1 | 2),
      });
    };

    const rebuildTextTargets = () => {
      targetDirtyRef.current = false;
      const { flowAngle: curFlowAngle, effectiveIntensity: curEffectiveInt, reducedMotion: curRm } =
        liveRef.current;
      const burstScale = Math.max(0.45, Math.min(1.35, curEffectiveInt || 1));
      const pts = sampleTextTargets(phraseRef.current, w, h, textPoolCount);
      const style = dissolveCycleRef.current % 4;
      const cx = w * 0.5;
      const cy = h * 0.5;

      for (let i = 0; i < textPool.length; i++) {
        const tp = textPool[i];
        if (tp.active && !curRm) {
          if (style === 0) {
            // wind-stream (smoothed burst)
            const ang = curFlowAngle + (Math.random() - 0.5) * 1.45;
            const spd = (120 + Math.random() * 210) * burstScale;
            tp.vx += Math.cos(ang) * spd;
            tp.vy += Math.sin(ang) * spd - 18 * burstScale;
          } else if (style === 1) {
            // radial-supernova (smoothed burst)
            const dx = tp.x - cx;
            const dy = tp.y - cy;
            const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.35;
            const spd = (165 + Math.random() * 270) * burstScale;
            tp.vx += Math.cos(ang) * spd;
            tp.vy += Math.sin(ang) * spd;
          } else if (style === 2) {
            // vortex-spin (smoothed burst)
            const dx = tp.x - cx;
            const dy = tp.y - cy;
            const ang = Math.atan2(dy, dx) + Math.PI * 0.44;
            const spd = (150 + Math.random() * 225) * burstScale;
            tp.vx += Math.cos(ang) * spd;
            tp.vy += Math.sin(ang) * spd;
          } else {
            // implode-pop (smoothed burst)
            const dx = cx - tp.x;
            const dy = cy - tp.y;
            const inv = 1 / Math.max(40, Math.hypot(dx, dy));
            const burst = (Math.random() < 0.5 ? 1 : -1) * (150 + Math.random() * 210) * burstScale;
            tp.vx += dx * inv * burst;
            tp.vy += dy * inv * burst;
          }
        }
        if (i < pts.length) {
          tp.tx = pts[i].x;
          tp.ty = pts[i].y;
          tp.active = true;
          const xNorm = Math.max(0, Math.min(1, tp.tx / Math.max(1, w)));
          tp.assembleDelay = curRm ? 0 : 0.11 + xNorm * 0.19 + (i % 7) * 0.008;
          if (curRm) {
            tp.x = tp.tx;
            tp.y = tp.ty;
          }
        } else {
          tp.active = false;
          tp.assembleDelay = 0;
        }
      }
    };

    const initialVariantIdx = Math.max(
      0,
      RIBBON_MODES.indexOf(liveRef.current.particleVariant as RibbonMode)
    );

    let rafId = 0;
    let lastNow = performance.now();
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    let t = 0;
    let settleTimer = 0;
    let morphTimer = 0;
    let morphIdx = initialVariantIdx;
    let morphBlend = 1;
    let prevVariant: RibbonMode = RIBBON_MODES[morphIdx];
    let currVariant: RibbonMode = RIBBON_MODES[morphIdx];
    let lastBeatIdx = -999;
    let lastAmbientRippleAt = 0;
    let lastBeatFxAt = 0;
    let lastSparkFxAt = 0;
    let lastBoltAt = 0;
    let lastCometAt = 0;
    let warpSurge = 0;
    let smoothBass = 0;
    let textGlowEnv = 0;

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const {
        trackId: curTrackId,
        hasTrack: curHasTrack,
        vibeEnergy: curVibeEnergy,
        isPlaying: curIsPlaying,
        beatSync: curBeatSync,
        reducedMotion: curReducedMotion,
        effectiveIntensity: curEffectiveIntensity,
        primaryHex: curPrimaryHex,
        accentHex: curAccentHex,
        flowAngle: curFlowAngle,
      } = liveRef.current;

      // Smoothly lerp particle palette colors without restarting the rAF loop
      const targetCols = computeTargetCols(curHasTrack, curPrimaryHex, curAccentHex);
      const colorLerp = 1 - Math.exp(-dt * 5.0);
      for (let slot = 0; slot < 3; slot++) {
        cols[slot][0] += (targetCols[slot][0] - cols[slot][0]) * colorLerp;
        cols[slot][1] += (targetCols[slot][1] - cols[slot][1]) * colorLerp;
        cols[slot][2] += (targetCols[slot][2] - cols[slot][2]) * colorLerp;
      }

      if (targetDirtyRef.current) {
        rebuildTextTargets();
        settleTimer = 0;
      }
      settleTimer += dt;
      morphTimer += dt;

      const audio = curBeatSync
        ? audioEngine.sample(dt, curVibeEnergy, curTrackId, curIsPlaying)
        : null;
      const reactive = curBeatSync && !curReducedMotion && curIsPlaying;
      const intensityScale = curReducedMotion
        ? 0
        : Math.min(1.5, Math.max(0.25, curEffectiveIntensity));

      const rawBass = reactive && audio ? audio.bass : 0;
      const bassRate = rawBass > smoothBass ? 14 : 6.0;
      smoothBass += (rawBass - smoothBass) * (1 - Math.exp(-dt * bassRate));

      const bp = reactive && audio ? (audio.beatPulse * 0.7 + audio.bass * 0.3) * intensityScale : 0;
      const highE = reactive && audio ? audio.high * intensityScale : 0;
      t += dt * (curReducedMotion ? 0.14 : (1 + bp * 0.72) * Math.max(0.25, intensityScale));

      const cx = w * 0.5;
      const cy = h * 0.5;

      // Rising-edge beatHit & bass transient -> ambient radial shockwave ripple + crisp letter glow pulse
      if (reactive && audio) {
        const isFreshBeat = audio.beatHit && audio.beatIndex !== lastBeatIdx;
        if (isFreshBeat) {
          lastBeatIdx = audio.beatIndex;
          textGlowEnv = Math.min(
            1,
            Math.max(textGlowEnv, (0.55 + smoothBass * 0.45) * intensityScale)
          );
          if (now - lastAmbientRippleAt > 180) {
            lastAmbientRippleAt = now;
            spawnAmbientRipple((0.42 + smoothBass * 0.6) * intensityScale);
          }
        } else if (smoothBass > 0.54 && now - lastAmbientRippleAt > 280) {
          lastAmbientRippleAt = now;
          spawnAmbientRipple((0.4 + smoothBass * 0.55) * intensityScale);
        }
      }

      const glowTarget = reactive ? Math.min(0.58, smoothBass * 0.52 * intensityScale) : 0;
      textGlowEnv += (glowTarget - textGlowEnv) * (1 - Math.exp(-dt * 6.5));

      // Advance ambient radial ripples
      for (let i = ambientRipples.length - 1; i >= 0; i--) {
        const rip = ambientRipples[i];
        rip.r += (360 + smoothBass * 180) * dt;
        rip.strength *= Math.exp(-dt * 2.1);
        if (rip.r > rip.maxR + rip.bandWidth || rip.strength < 0.02) {
          ambientRipples.splice(i, 1);
        }
      }

      // Subtle atmospheric burst on lyric transition
      if (lyricChangePulseRef.current) {
        lyricChangePulseRef.current = false;
        if (!curReducedMotion) {
          spawnShockwave(cx, cy, true, true);
          spawnSparkBurst(cx, cy, 14, 0.72);
          spawnAmbientRipple(0.75 * Math.max(0.4, intensityScale));
          warpSurge = 0.38;
          if (dissolveCycleRef.current % 4 === 0) {
            prevVariant = currVariant;
            morphIdx = (morphIdx + 1) % RIBBON_MODES.length;
            currVariant = RIBBON_MODES[morphIdx];
            morphBlend = 0;
            morphTimer = 0;
          }
        }
      }

      // Periodically morph ambient ribbon formations every ~10 seconds
      if (morphTimer > 10 && !curReducedMotion) {
        morphTimer = 0;
        prevVariant = currVariant;
        morphIdx = (morphIdx + 1) % RIBBON_MODES.length;
        currVariant = RIBBON_MODES[morphIdx];
        morphBlend = 0;
      }
      morphBlend = Math.min(1, morphBlend + dt * 0.55);
      const smoothMorph = morphBlend * morphBlend * (3 - 2 * morphBlend);

      // Decay warp surge
      warpSurge = Math.max(0, warpSurge - dt * 1.65);

      // Restrained audio-reactive background accents
      if (reactive) {
        if (audio?.isBarDownbeat && now - lastBeatFxAt > 1400) {
          lastBeatFxAt = now;
          spawnShockwave(cx, cy, false, false);
          if (now - lastSparkFxAt > 2400) {
            lastSparkFxAt = now;
            const fx = cx + (Math.random() - 0.5) * w * 0.5;
            const fy = cy + (Math.random() - 0.5) * h * 0.4;
            spawnSparkBurst(fx, fy, 10, 0.65);
          }
          warpSurge = Math.max(warpSurge, 0.32);
        }
        if (highE > 0.62 && now - lastBoltAt > 3200) {
          lastBoltAt = now;
          spawnLightning(cx, cy);
        }
        if (now - lastCometAt > 5500 + Math.random() * 3500) {
          lastCometAt = now;
          spawnComet();
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = 'rgba(4, 5, 14, 0.34)';
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'lighter';

      const c0r = Math.round(cols[0][0]);
      const c0g = Math.round(cols[0][1]);
      const c0b = Math.round(cols[0][2]);
      const c1r = Math.round(cols[1][0]);
      const c1g = Math.round(cols[1][1]);
      const c1b = Math.round(cols[1][2]);

      // Subtle 3D star-depth streaks
      if (!curReducedMotion) {
        const zSpeed = dt * (0.22 + bp * 0.75 + warpSurge * 0.65) * (curIsPlaying ? 1 : 0.35);
        const focal = Math.min(w, h) * 0.68;
        ctx.lineCap = 'round';
        for (let i = 0; i < warpStars.length; i++) {
          const st = warpStars[i];
          st.pz = st.z;
          st.z -= zSpeed;
          if (st.z <= 0.04) {
            st.x = (Math.random() - 0.5) * 2.2;
            st.y = (Math.random() - 0.5) * 2.2;
            st.z = 1;
            st.pz = 1;
          }
          const sx = cx + (st.x / st.z) * focal;
          const sy = cy + (st.y / st.z) * focal;
          const px = cx + (st.x / st.pz) * focal;
          const py = cy + (st.y / st.pz) * focal;
          const depthA = Math.max(0.05, Math.min(0.36, (1 - st.z) * (0.28 + bp * 0.22 + warpSurge * 0.16)));
          const sr = Math.round(cols[st.colorSlot][0]);
          const sg = Math.round(cols[st.colorSlot][1]);
          const sb = Math.round(cols[st.colorSlot][2]);
          ctx.strokeStyle = `rgba(${sr},${sg},${sb},${depthA.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.45, (1 - st.z) * (1.1 + warpSurge * 0.55));
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
      }

      // Soft sweeping nebula ribbon glow under particle rivers
      for (let k = 0; k < 3; k++) {
        const u = 0.2 + k * 0.3;
        const pA = getRibbonPoint(u, k, 0, t, w, h, prevVariant, curFlowAngle);
        const pB = getRibbonPoint(u, k, 0, t, w, h, currVariant, curFlowAngle);
        const rx = pA.x + (pB.x - pA.x) * smoothMorph;
        const ry = pA.y + (pB.y - pA.y) * smoothMorph;
        const rRad = Math.min(w, h) * (0.34 + bp * 0.06);
        const neb = ctx.createRadialGradient(rx, ry, 0, rx, ry, rRad);
        const [rr, gg, bb] = k % 2 === 0 ? [c0r, c0g, c0b] : [c1r, c1g, c1b];
        neb.addColorStop(0, `rgba(${rr},${gg},${bb},${(0.075 + bp * 0.045).toFixed(3)})`);
        neb.addColorStop(0.55, `rgba(${c1r},${c1g},${c1b},0.025)`);
        neb.addColorStop(1, 'rgba(4,5,14,0)');
        ctx.fillStyle = neb;
        ctx.beginPath();
        ctx.arc(rx, ry, rRad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Whisper-thin single tilted orbital ellipse
      if (!curReducedMotion) {
        const baseR = Math.min(w, h) * (0.28 + bp * 0.04);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * 0.11);
        ctx.lineWidth = 0.85;
        ctx.strokeStyle = `rgba(224,242,254,${(0.04 + highE * 0.06).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, baseR * 1.52, baseR * 0.54, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Moving morphing cosmic stardust ribbon streams + radial beat shockwave ripple
      const hasRipples = ambientRipples.length > 0 && !curReducedMotion;
      for (const p of ambient) {
        p.u += p.speed * (1 + bp * 0.8) * (curReducedMotion ? 0.14 : 1) * dt;
        if (p.u > 1.08) p.u -= 1.16;

        const ptA = getRibbonPoint(p.u, p.ribbon, p.vOffset, t, w, h, prevVariant, curFlowAngle);
        const ptB = getRibbonPoint(p.u, p.ribbon, p.vOffset, t, w, h, currVariant, curFlowAngle);
        let px = ptA.x + (ptB.x - ptA.x) * smoothMorph + Math.sin(t * 1.2 + p.phase) * 5;
        let py = ptA.y + (ptB.y - ptA.y) * smoothMorph + Math.cos(t * 1.0 + p.phase) * 4;
        let rippleLift = 0;

        if (hasRipples) {
          const rdx = px - cx;
          const rdy = py - cy;
          const dist = Math.hypot(rdx, rdy);
          if (dist > 1) {
            const invDist = 1 / dist;
            const nx = rdx * invDist;
            const ny = rdy * invDist;
            for (let ri = 0; ri < ambientRipples.length; ri++) {
              const rip = ambientRipples[ri];
              const delta = Math.abs(dist - rip.r);
              if (delta < rip.bandWidth) {
                const wave = 0.5 * (1 + Math.cos((delta / rip.bandWidth) * Math.PI));
                const push = wave * rip.strength * 14;
                const swirl = wave * rip.strength * 4;
                px += nx * push - ny * swirl;
                py += ny * push + nx * swirl;
                if (wave * rip.strength > rippleLift) rippleLift = wave * rip.strength;
              }
            }
          }
        }

        const tw = 0.55 + 0.45 * Math.sin(t * 1.9 + p.phase);
        const r = Math.round(cols[p.colorSlot][0]);
        const g = Math.round(cols[p.colorSlot][1]);
        const b = Math.round(cols[p.colorSlot][2]);
        const finalA = Math.min(0.92, p.alpha * tw * (0.72 + bp * 0.38) + rippleLift * 0.28);
        ctx.fillStyle = `rgba(${r},${g},${b},${finalA.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size * (1 + bp * 0.28 + rippleLift * 0.42), 0, Math.PI * 2);
        ctx.fill();
      }

      // EFFECT A: Expanding Sonic Shockwave & Chromatic Rings
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += sw.speed * dt;
        const frac = sw.r / sw.maxR;
        if (frac >= 1) {
          shockwaves.splice(i, 1);
          continue;
        }
        const a = sw.alpha * (1 - frac) * (1 - frac);
        const rr = Math.round(cols[sw.colorSlot][0]);
        const gg = Math.round(cols[sw.colorSlot][1]);
        const bb = Math.round(cols[sw.colorSlot][2]);
        ctx.lineWidth = sw.lineW * (1 - frac * 0.5);
        ctx.strokeStyle = `rgba(${rr},${gg},${bb},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();

        if (sw.chromatic) {
          ctx.lineWidth = Math.max(0.6, sw.lineW * 0.55);
          ctx.strokeStyle = `rgba(${c0r},${c0g},${c0b},${(a * 0.35).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sw.x - 3, sw.y, sw.r + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(244,114,182,${(a * 0.35).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sw.x + 3, sw.y, Math.max(2, sw.r - 5), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Delicate hairline energy filaments
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          bolts.splice(i, 1);
          continue;
        }
        const fade = 1 - b.life / b.maxLife;
        const br = Math.round(cols[b.colorSlot][0]);
        const bg = Math.round(cols[b.colorSlot][1]);
        const bb = Math.round(cols[b.colorSlot][2]);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // Soft outer glow stroke
        ctx.strokeStyle = `rgba(${br},${bg},${bb},${(fade * 0.18).toFixed(3)})`;
        ctx.lineWidth = b.width * 2.4;
        ctx.beginPath();
        b.pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        // Fine core
        ctx.strokeStyle = `rgba(255,255,255,${(fade * 0.42).toFixed(3)})`;
        ctx.lineWidth = b.width * 0.8;
        ctx.stroke();
      }

      // Subtle radial spark bursts
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const prevX = sp.x;
        const prevY = sp.y;
        sp.vx *= Math.exp(-2.8 * dt);
        sp.vy *= Math.exp(-2.8 * dt);
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        const fade = 1 - sp.life / sp.maxLife;
        const sr = Math.round(cols[sp.colorSlot][0]);
        const sg = Math.round(cols[sp.colorSlot][1]);
        const sb = Math.round(cols[sp.colorSlot][2]);
        ctx.strokeStyle = `rgba(${sr},${sg},${sb},${(fade * 0.55).toFixed(3)})`;
        ctx.lineWidth = sp.size * fade;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      }

      // Rare shooting comets
      for (let i = comets.length - 1; i >= 0; i--) {
        const cm = comets[i];
        cm.life += dt;
        cm.x += cm.vx * dt;
        cm.y += cm.vy * dt;
        if (cm.life >= cm.maxLife || cm.x < -200 || cm.x > w + 200) {
          comets.splice(i, 1);
          continue;
        }
        const spd = Math.max(1, Math.hypot(cm.vx, cm.vy));
        const tx = cm.x - (cm.vx / spd) * cm.tailLen;
        const ty = cm.y - (cm.vy / spd) * cm.tailLen;
        const fade = Math.sin((cm.life / cm.maxLife) * Math.PI);
        const cr = Math.round(cols[cm.colorSlot][0]);
        const cg = Math.round(cols[cm.colorSlot][1]);
        const cb = Math.round(cols[cm.colorSlot][2]);
        const grad = ctx.createLinearGradient(tx, ty, cm.x, cm.y);
        grad.addColorStop(0, `rgba(${cr},${cg},${cb},0)`);
        grad.addColorStop(1, `rgba(255,255,255,${(fade * 0.55).toFixed(3)})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(cm.x, cm.y);
        ctx.stroke();
      }

      // Switch to normal blending so formed lyric particles remain ultra crisp
      ctx.globalCompositeOperation = 'source-over';
      glowPts.length = 0;
      const spring = curReducedMotion ? 22 : 12.2 + bp * 3.8;
      const damp = Math.exp(-6.0 * dt);
      const emitHalos = textGlowEnv > 0.1 && performanceMode !== 'low' && !curReducedMotion;

      for (let i = 0; i < textPool.length; i++) {
        const tp = textPool[i];
        let formed = 0;

        if (tp.active) {
          if (settleTimer < tp.assembleDelay) {
            const scatterT = tp.assembleDelay > 0 ? 1 - settleTimer / tp.assembleDelay : 0;
            const curlAng =
              Math.sin(tp.x * 0.013 + t * 2.4 + tp.phase * 0.35) * Math.PI +
              Math.cos(tp.y * 0.015 - t * 2.1) * 1.4;
            const curlForce = 115 * scatterT * scatterT;
            const dragFast = Math.exp(-dt * 3.4);
            tp.vx = tp.vx * dragFast + Math.cos(curlAng) * curlForce * dt;
            tp.vy = tp.vy * dragFast + Math.sin(curlAng) * curlForce * dt;
            tp.x += tp.vx * dt;
            tp.y += tp.vy * dt;
          } else {
            const dx = tp.tx - tp.x;
            const dy = tp.ty - tp.y;
            const distSq = dx * dx + dy * dy;
            formed = distSq < 36 ? 1 : distSq < 400 ? 1 - (distSq - 36) / 364 : 0;

            const pullU = Math.min(1, (settleTimer - tp.assembleDelay) / 0.24);
            const pullRamp = pullU * pullU * (3 - 2 * pullU);

            const isEdgeShedder = i % 10 === 0 && !curReducedMotion;
            const shed = isEdgeShedder ? (0.45 + bp * 0.65) * Math.sin(t * 3.0 + tp.phase) : 0;
            const driftX = curReducedMotion ? 0 : Math.sin(t * 1.8 + tp.phase) * 0.32 + shed * 4.5;
            const driftY = curReducedMotion ? 0 : Math.cos(t * 1.6 + tp.phase) * 0.32 - Math.abs(shed) * 3.6;
            const localSpring = (isEdgeShedder ? spring * 0.78 : spring) * pullRamp;
            tp.vx = (tp.vx + (dx * localSpring + driftX) * dt) * damp;
            tp.vy = (tp.vy + (dy * localSpring + driftY) * dt) * damp;
            tp.x += tp.vx * dt;
            tp.y += tp.vy * dt;
          }
        } else {
          const ang = curFlowAngle + Math.sin(t * 0.55 + tp.phase) * 0.7;
          const dragSlow = Math.exp(-dt * 2.45);
          tp.vx = tp.vx * dragSlow + Math.cos(ang) * 32 * dt;
          tp.vy = tp.vy * dragSlow + Math.sin(ang) * 24 * dt;
          tp.x += tp.vx * dt;
          tp.y += tp.vy * dt;
          if (tp.x < -20) tp.x = w + 20;
          if (tp.x > w + 20) tp.x = -20;
          if (tp.y < -20) tp.y = h + 20;
          if (tp.y > h + 20) tp.y = -20;
        }

        let r: number;
        let g: number;
        let b: number;
        if (tp.active) {
          const xNorm = Math.max(0, Math.min(1, tp.tx / Math.max(1, w)));
          if (xNorm < 0.5) {
            const k = xNorm * 2;
            r = Math.round(cols[1][0] * (1 - k) + cols[2][0] * k);
            g = Math.round(cols[1][1] * (1 - k) + cols[2][1] * k);
            b = Math.round(cols[1][2] * (1 - k) + cols[2][2] * k);
          } else {
            const k = (xNorm - 0.5) * 2;
            r = Math.round(cols[2][0] * (1 - k) + cols[0][0] * k);
            g = Math.round(cols[2][1] * (1 - k) + cols[0][1] * k);
            b = Math.round(cols[2][2] * (1 - k) + cols[0][2] * k);
          }
          const whiteLift = formed * textGlowEnv * 0.48;
          if (whiteLift > 0.01) {
            r = Math.round(r + (255 - r) * whiteLift);
            g = Math.round(g + (255 - g) * whiteLift);
            b = Math.round(b + (255 - b) * whiteLift);
          }
          if (emitHalos && i % 4 === 0 && formed > 0.25) {
            glowPts.push({
              x: tp.x,
              y: tp.y,
              r,
              g,
              b,
              size: tp.size * (2.6 + textGlowEnv * 1.4),
              strength: formed * textGlowEnv * 0.24,
            });
          }
        } else {
          r = Math.round(cols[tp.colorSlot][0]);
          g = Math.round(cols[tp.colorSlot][1]);
          b = Math.round(cols[tp.colorSlot][2]);
        }

        const alpha = tp.active
          ? Math.min(0.98, 0.8 + formed * textGlowEnv * 0.18)
          : Math.max(0.06, 0.18 * (0.5 + 0.5 * Math.sin(t + tp.phase)));
        const radius = tp.active ? tp.size * (1 + formed * textGlowEnv * 0.16) : tp.size;
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lightweight additive glow halo pass on beat-pulsed formed letters (zero shadowBlur)
      if (glowPts.length > 0) {
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < glowPts.length; i++) {
          const gp = glowPts[i];
          ctx.fillStyle = `rgba(${gp.r},${gp.g},${gp.b},${gp.strength.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, gp.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      }

      // Draw crisp accessible fallback text only when Reduced Motion is enabled
      if (curReducedMotion && phraseRef.current.trim()) {
        const lines = splitLyricLines(phraseRef.current.toUpperCase());
        const cw = Math.min(1100, Math.round(w * 0.8));
        const ch = Math.min(340, Math.round(h * 0.48));
        const maxLen = Math.max(8, ...lines.map((l) => l.length));
        let fontSize = Math.min(78, Math.max(34, Math.round(cw / (maxLen * 0.62))));
        fontSize = Math.min(fontSize, Math.round(ch / (lines.length * 1.38)));

        const grad = ctx.createLinearGradient(w * 0.25, h * 0.35, w * 0.75, h * 0.65);
        grad.addColorStop(0, 'rgba(196, 181, 253, 0.92)');
        grad.addColorStop(0.55, 'rgba(224, 242, 254, 0.92)');
        grad.addColorStop(1, 'rgba(103, 232, 249, 0.92)');

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${fontSize}px "Syne", "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = grad;
        const lineGap = fontSize * 1.1;
        const startY = h * 0.5 - ((lines.length - 1) * lineGap) / 2;
        lines.forEach((line, idx) => {
          ctx.fillText(line, w * 0.5, startY + idx * lineGap, cw * 0.94);
        });
      }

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
  }, [particleDensity, reducedMotion, performanceMode]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#04050e] select-none">
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />

      {track && isLoading && (
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-3 text-white/60">
          <Sparkles className="h-7 w-7 text-cyan-300/60" />
          <p className="text-xs uppercase tracking-[0.28em]">Gathering stardust...</p>
        </div>
      )}
    </div>
  );
});
