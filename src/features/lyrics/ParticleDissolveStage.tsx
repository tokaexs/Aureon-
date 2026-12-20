import { memo, useEffect, useMemo, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useSonoraStore } from '@/store/useSonoraStore';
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
  let fontSize = Math.min(92, Math.max(40, Math.round(cw / (maxLen * 0.56))));
  fontSize = Math.min(fontSize, Math.round(ch / (lines.length * 1.32)));

  octx.clearRect(0, 0, cw, ch);
  octx.fillStyle = '#ffffff';
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.font = `700 ${fontSize}px "Oswald", "Syne", sans-serif`;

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

function drawPolygonWireframe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotation: number
): void {
  ctx.beginPath();
  for (let i = 0; i <= sides; i++) {
    const a = rotation + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * radius;
    const y = cy + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
}

function drawStarburstWireframe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotation: number
): void {
  ctx.beginPath();
  const total = points * 2;
  for (let i = 0; i <= total; i++) {
    const a = rotation + (i / total) * Math.PI * 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
}

export const ParticleDissolveStage = memo(function ParticleDissolveStage() {
  const { lyrics, isLoading, track, activeIndex } = useSyncedLyricIndex();
  const palette = useSonoraStore((s) => s.palette);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);
  const beatSync = useSonoraStore((s) => s.beatSync);
  const particleDensity = useSonoraStore((s) => s.particleDensity);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const performanceMode = useSonoraStore((s) => s.settings.performanceMode);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);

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
    const ambientCount = Math.round(1650 * density);
    const textPoolCount = Math.round(2800 * density);
    const warpCount = Math.round(180 * density);

    const ambient: AmbientParticle[] = Array.from({ length: ambientCount }, (_, i) => {
      const g = (Math.random() + Math.random() + Math.random() - 1.5) * 0.85;
      const ribbon = i % 4;
      const spread = ribbon === 3 ? 165 : 58;
      return {
        u: Math.random(),
        vOffset: g * spread,
        speed: 0.036 + (i % 5) * 0.009 + Math.random() * 0.015,
        size: 0.65 + Math.pow(Math.random(), 2.4) * 2.2,
        alpha: 0.24 + Math.random() * 0.72,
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
      size: 0.95 + (i % 4) * 0.22,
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
    const bolts: LightningBolt[] = [];
    const sparks: SparkBurst[] = [];
    const comets: ShootingComet[] = [];

    // Luminous cosmic stardust palette tuned to track accent/primary + starlight ice
    const accentRgb = track ? hexToRgb(palette.accent, [56, 210, 248]) : [56, 210, 248];
    const primaryRgb = track ? hexToRgb(palette.primary, [129, 98, 248]) : [129, 98, 248];
    const cols: Array<[number, number, number]> = [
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

    const spawnShockwave = (x: number, y: number, chromatic: boolean, big = false) => {
      if (reducedMotion || shockwaves.length > 14) return;
      shockwaves.push({
        x,
        y,
        r: big ? 28 : 18,
        maxR: Math.max(w, h) * (big ? 0.68 : 0.46),
        speed: big ? 540 : 410,
        alpha: big ? 0.65 : 0.42,
        lineW: big ? 3.2 : 2.0,
        colorSlot: (Math.floor(Math.random() * 3) as 0 | 1 | 2),
        chromatic,
      });
    };

    const spawnLightning = (cx: number, cy: number, intense = false) => {
      if (reducedMotion || bolts.length > 10) return;
      const angA = Math.random() * Math.PI * 2;
      const angB = angA + Math.PI * (0.45 + Math.random() * 0.7);
      const radA = Math.min(w, h) * (0.18 + Math.random() * 0.25);
      const radB = Math.min(w, h) * (0.28 + Math.random() * 0.36);
      const x1 = intense ? Math.random() * w : cx + Math.cos(angA) * radA;
      const y1 = intense ? (Math.random() < 0.5 ? 0 : h) : cy + Math.sin(angA) * radA;
      const x2 = intense ? Math.random() * w : cx + Math.cos(angB) * radB;
      const y2 = intense ? (y1 === 0 ? h * (0.35 + Math.random() * 0.4) : h * (0.2 + Math.random() * 0.4)) : cy + Math.sin(angB) * radB;
      bolts.push({
        pts: buildLightningPath(x1, y1, x2, y2, 4, intense ? 110 : 75),
        life: 0,
        maxLife: 0.16 + Math.random() * 0.14,
        colorSlot: (Math.floor(Math.random() * 3) as 0 | 1 | 2),
        width: intense ? 2.4 : 1.6,
      });
    };

    const spawnSparkBurst = (cx: number, cy: number, count: number, power = 1) => {
      if (reducedMotion) return;
      const cap = 260;
      const slotBase = Math.floor(Math.random() * 3);
      for (let i = 0; i < count && sparks.length < cap; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (120 + Math.random() * 360) * power;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.6,
          size: 1.4 + Math.random() * 2.2,
          colorSlot: (((slotBase + (i % 2)) % 3) as 0 | 1 | 2),
        });
      }
    };

    const spawnComet = () => {
      if (reducedMotion || comets.length > 5) return;
      const fromLeft = Math.random() < 0.5;
      const startX = fromLeft ? -60 : w + 60;
      const startY = Math.random() * h * 0.65;
      const speed = 640 + Math.random() * 480;
      const angle = fromLeft ? 0.18 + Math.random() * 0.35 : Math.PI - (0.18 + Math.random() * 0.35);
      comets.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 1.4 + Math.random() * 0.6,
        tailLen: 95 + Math.random() * 90,
        colorSlot: (Math.floor(Math.random() * 3) as 0 | 1 | 2),
      });
    };

    const rebuildTextTargets = () => {
      targetDirtyRef.current = false;
      const pts = sampleTextTargets(phraseRef.current, w, h, textPoolCount);
      const style = dissolveCycleRef.current % 4;
      const cx = w * 0.5;
      const cy = h * 0.5;

      for (let i = 0; i < textPool.length; i++) {
        const tp = textPool[i];
        if (tp.active && !reducedMotion) {
          if (style === 0) {
            // wind-stream
            const ang = profile.flowAngle + (Math.random() - 0.5) * 1.45;
            const spd = 160 + Math.random() * 280;
            tp.vx += Math.cos(ang) * spd;
            tp.vy += Math.sin(ang) * spd - 24;
          } else if (style === 1) {
            // radial-supernova
            const dx = tp.x - cx;
            const dy = tp.y - cy;
            const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.35;
            const spd = 220 + Math.random() * 360;
            tp.vx += Math.cos(ang) * spd;
            tp.vy += Math.sin(ang) * spd;
          } else if (style === 2) {
            // vortex-spin
            const dx = tp.x - cx;
            const dy = tp.y - cy;
            const ang = Math.atan2(dy, dx) + Math.PI * 0.44;
            const spd = 200 + Math.random() * 300;
            tp.vx += Math.cos(ang) * spd;
            tp.vy += Math.sin(ang) * spd;
          } else {
            // implode-pop
            const dx = cx - tp.x;
            const dy = cy - tp.y;
            const inv = 1 / Math.max(40, Math.hypot(dx, dy));
            const burst = (Math.random() < 0.5 ? 1 : -1) * (200 + Math.random() * 280);
            tp.vx += dx * inv * burst;
            tp.vy += dy * inv * burst;
          }
        }
        if (i < pts.length) {
          tp.tx = pts[i].x;
          tp.ty = pts[i].y;
          tp.active = true;
          const xNorm = Math.max(0, Math.min(1, tp.tx / Math.max(1, w)));
          tp.assembleDelay = reducedMotion ? 0 : xNorm * 0.18;
          if (reducedMotion) {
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
      RIBBON_MODES.indexOf(profile.particleVariant as RibbonMode)
    );

    let rafId = 0;
    let lastNow = performance.now();
    let t = 0;
    let settleTimer = 0;
    let morphTimer = 0;
    let morphIdx = initialVariantIdx;
    let morphBlend = 1;
    let prevVariant: RibbonMode = RIBBON_MODES[morphIdx];
    let currVariant: RibbonMode = RIBBON_MODES[morphIdx];
    let lastBeatFxAt = 0;
    let lastBoltAt = 0;
    let lastCometAt = 0;
    let warpSurge = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      if (targetDirtyRef.current) {
        rebuildTextTargets();
        settleTimer = 0;
      }
      settleTimer += dt;
      morphTimer += dt;

      const audio = beatSync ? audioEngine.sample(dt, vibeEnergy, track?.id, isPlaying) : null;
      const bp = reducedMotion || !audio ? 0 : audio.beatPulse * 0.7 + audio.bass * 0.3;
      const midE = reducedMotion || !audio ? 0 : audio.mid;
      const highE = reducedMotion || !audio ? 0 : audio.high;
      t += dt * (reducedMotion ? 0.14 : 1 + bp * 1.15);

      const cx = w * 0.5;
      const cy = h * 0.5;

      // Trigger dramatic bursts on every lyric transition
      if (lyricChangePulseRef.current) {
        lyricChangePulseRef.current = false;
        if (!reducedMotion) {
          spawnShockwave(cx, cy, true, true);
          spawnShockwave(cx, cy, false, false);
          spawnLightning(cx, cy, true);
          spawnSparkBurst(cx, cy, 42, 1.15);
          spawnComet();
          warpSurge = 1.0;
          if (dissolveCycleRef.current % 3 === 0) {
            prevVariant = currVariant;
            morphIdx = (morphIdx + 1) % RIBBON_MODES.length;
            currVariant = RIBBON_MODES[morphIdx];
            morphBlend = 0;
            morphTimer = 0;
          }
        }
      }

      // Periodically morph ambient ribbon formations every ~10 seconds
      if (morphTimer > 10 && !reducedMotion) {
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

      // Audio-reactive crazy FX triggers
      if (!reducedMotion && isPlaying) {
        const strongBeat = Boolean(audio?.beatHit) || bp > 0.72;
        if (strongBeat && now - lastBeatFxAt > 280) {
          lastBeatFxAt = now;
          spawnShockwave(cx, cy, Boolean(audio?.isBarDownbeat), Boolean(audio?.isBarDownbeat));
          if (audio?.isBarDownbeat) {
            const fx = cx + (Math.random() - 0.5) * w * 0.55;
            const fy = cy + (Math.random() - 0.5) * h * 0.45;
            spawnSparkBurst(fx, fy, 32, 0.95);
            warpSurge = Math.max(warpSurge, 0.72);
          }
        }
        if (highE > 0.42 && now - lastBoltAt > 420) {
          lastBoltAt = now;
          spawnLightning(cx, cy, highE > 0.65);
        }
        if (now - lastCometAt > 2600 + Math.random() * 1400) {
          lastCometAt = now;
          spawnComet();
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = 'rgba(4, 5, 14, 0.24)';
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'lighter';

      const [c0r, c0g, c0b] = cols[0];
      const [c1r, c1g, c1b] = cols[1];

      // EFFECT C: 3D Hyperspace Warp Star-Streaks
      if (!reducedMotion) {
        const zSpeed = dt * (0.42 + bp * 1.85 + warpSurge * 1.45) * (isPlaying ? 1 : 0.35);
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
          const depthA = Math.max(0.08, Math.min(0.85, (1 - st.z) * (0.68 + bp * 0.45 + warpSurge * 0.35)));
          const [sr, sg, sb] = cols[st.colorSlot];
          ctx.strokeStyle = `rgba(${sr},${sg},${sb},${depthA.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.7, (1 - st.z) * (2.1 + warpSurge * 1.4));
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
      }

      // Soft sweeping nebula ribbon glow under particle rivers
      for (let k = 0; k < 3; k++) {
        const u = 0.2 + k * 0.3;
        const pA = getRibbonPoint(u, k, 0, t, w, h, prevVariant, profile.flowAngle);
        const pB = getRibbonPoint(u, k, 0, t, w, h, currVariant, profile.flowAngle);
        const rx = pA.x + (pB.x - pA.x) * smoothMorph;
        const ry = pA.y + (pB.y - pA.y) * smoothMorph;
        const rRad = Math.min(w, h) * (0.34 + bp * 0.07);
        const neb = ctx.createRadialGradient(rx, ry, 0, rx, ry, rRad);
        const [rr, gg, bb] = k % 2 === 0 ? [c0r, c0g, c0b] : [c1r, c1g, c1b];
        neb.addColorStop(0, `rgba(${rr},${gg},${bb},${(0.12 + bp * 0.08).toFixed(3)})`);
        neb.addColorStop(0.55, `rgba(${c1r},${c1g},${c1b},0.04)`);
        neb.addColorStop(1, 'rgba(4,5,14,0)');
        ctx.fillStyle = neb;
        ctx.beginPath();
        ctx.arc(rx, ry, rRad, 0, Math.PI * 2);
        ctx.fill();
      }

      // EFFECT E: Rotating Neon Prism / Sacred-Geometry Wireframes
      if (!reducedMotion) {
        const baseR = Math.min(w, h) * (0.28 + bp * 0.08);
        ctx.save();
        ctx.lineWidth = 1.2 + bp * 0.9;
        ctx.strokeStyle = `rgba(${c0r},${c0g},${c0b},${(0.12 + bp * 0.16).toFixed(3)})`;
        drawPolygonWireframe(ctx, cx, cy, baseR, 6, t * 0.18);

        ctx.strokeStyle = `rgba(${c1r},${c1g},${c1b},${(0.1 + midE * 0.16).toFixed(3)})`;
        drawStarburstWireframe(ctx, cx, cy, baseR * 1.26, baseR * 0.72, 8, -t * 0.12);

        // Tilted orbital ring
        ctx.translate(cx, cy);
        ctx.rotate(t * 0.14);
        ctx.strokeStyle = `rgba(224,242,254,${(0.08 + highE * 0.14).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, baseR * 1.55, baseR * 0.56, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Moving morphing cosmic stardust ribbon streams
      for (const p of ambient) {
        p.u += p.speed * (1 + bp * 0.8) * (reducedMotion ? 0.14 : 1) * dt;
        if (p.u > 1.08) p.u -= 1.16;

        const ptA = getRibbonPoint(p.u, p.ribbon, p.vOffset, t, w, h, prevVariant, profile.flowAngle);
        const ptB = getRibbonPoint(p.u, p.ribbon, p.vOffset, t, w, h, currVariant, profile.flowAngle);
        const px = ptA.x + (ptB.x - ptA.x) * smoothMorph + Math.sin(t * 1.2 + p.phase) * 5;
        const py = ptA.y + (ptB.y - ptA.y) * smoothMorph + Math.cos(t * 1.0 + p.phase) * 4;

        const tw = 0.55 + 0.45 * Math.sin(t * 1.9 + p.phase);
        const [r, g, b] = cols[p.colorSlot];
        ctx.fillStyle = `rgba(${r},${g},${b},${(p.alpha * tw * (0.72 + bp * 0.38)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size * (1 + bp * 0.28), 0, Math.PI * 2);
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
        const [rr, gg, bb] = cols[sw.colorSlot];
        ctx.lineWidth = sw.lineW * (1 - frac * 0.5);
        ctx.strokeStyle = `rgba(${rr},${gg},${bb},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();

        if (sw.chromatic) {
          ctx.lineWidth = Math.max(0.8, sw.lineW * 0.6);
          ctx.strokeStyle = `rgba(${c0r},${c0g},${c0b},${(a * 0.72).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sw.x - 4, sw.y, sw.r + 6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(244,114,182,${(a * 0.65).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sw.x + 4, sw.y, Math.max(2, sw.r - 6), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // EFFECT B: Electric Plasma Lightning Arcs
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          bolts.splice(i, 1);
          continue;
        }
        const fade = 1 - b.life / b.maxLife;
        const [br, bg, bb] = cols[b.colorSlot];
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // Outer glow stroke
        ctx.strokeStyle = `rgba(${br},${bg},${bb},${(fade * 0.55).toFixed(3)})`;
        ctx.lineWidth = b.width * 3.2;
        ctx.beginPath();
        b.pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        // Hot white core
        ctx.strokeStyle = `rgba(255,255,255,${(fade * 0.92).toFixed(3)})`;
        ctx.lineWidth = b.width * 0.9;
        ctx.stroke();
      }

      // EFFECT D: Supernova Firework / Radial Spark Bursts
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
        const [sr, sg, sb] = cols[sp.colorSlot];
        ctx.strokeStyle = `rgba(${sr},${sg},${sb},${(fade * 0.9).toFixed(3)})`;
        ctx.lineWidth = sp.size * fade;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      }

      // EFFECT F: Shooting Comets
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
        const [cr, cg, cb] = cols[cm.colorSlot];
        const grad = ctx.createLinearGradient(tx, ty, cm.x, cm.y);
        grad.addColorStop(0, `rgba(${cr},${cg},${cb},0)`);
        grad.addColorStop(1, `rgba(255,255,255,${(fade * 0.95).toFixed(3)})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(cm.x, cm.y);
        ctx.stroke();
      }

      // Switch to normal blending so the active lyric particles remain ultra crisp
      ctx.globalCompositeOperation = 'source-over';
      const spring = reducedMotion ? 22 : 12.2 + bp * 3.8;
      const damp = Math.exp(-6.0 * dt);
      for (let i = 0; i < textPool.length; i++) {
        const tp = textPool[i];
        if (tp.active) {
          if (settleTimer < tp.assembleDelay) {
            const ang = profile.flowAngle + Math.sin(t * 0.9 + tp.phase) * 0.6;
            const dragFast = Math.exp(-dt * 3.7);
            tp.vx = tp.vx * dragFast + Math.cos(ang) * 45 * dt;
            tp.vy = tp.vy * dragFast + Math.sin(ang) * 35 * dt;
            tp.x += tp.vx * dt;
            tp.y += tp.vy * dt;
          } else {
            const dx = tp.tx - tp.x;
            const dy = tp.ty - tp.y;
            const isEdgeShedder = i % 10 === 0 && !reducedMotion;
            const shed = isEdgeShedder ? (0.45 + bp * 1.4) * Math.sin(t * 3.2 + tp.phase) : 0;
            const jitterX = reducedMotion ? 0 : Math.sin(t * 2.4 + tp.phase) * (0.65 + bp * 2.1) + shed * 18;
            const jitterY = reducedMotion ? 0 : Math.cos(t * 2.1 + tp.phase) * (0.55 + bp * 1.6) - Math.abs(shed) * 14;
            const localSpring = isEdgeShedder ? spring * 0.72 : spring;
            tp.vx = (tp.vx + (dx * localSpring + jitterX) * dt) * damp;
            tp.vy = (tp.vy + (dy * localSpring + jitterY) * dt) * damp;
            tp.x += tp.vx * dt;
            tp.y += tp.vy * dt;
          }
        } else {
          const ang = profile.flowAngle + Math.sin(t * 0.55 + tp.phase) * 0.7;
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
        } else {
          [r, g, b] = cols[tp.colorSlot];
        }

        const alpha = tp.active
          ? Math.min(0.98, 0.84 + bp * 0.14)
          : Math.max(0.08, 0.24 * (0.5 + 0.5 * Math.sin(t + tp.phase)));
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, tp.size * (1 + bp * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw crisp accessible fallback text only when Reduced Motion is enabled
      if (reducedMotion && phraseRef.current.trim()) {
        const lines = splitLyricLines(phraseRef.current.toUpperCase());
        const cw = Math.min(1100, Math.round(w * 0.8));
        const ch = Math.min(340, Math.round(h * 0.48));
        const maxLen = Math.max(8, ...lines.map((l) => l.length));
        let fontSize = Math.min(92, Math.max(40, Math.round(cw / (maxLen * 0.56))));
        fontSize = Math.min(fontSize, Math.round(ch / (lines.length * 1.32)));

        const grad = ctx.createLinearGradient(w * 0.25, h * 0.35, w * 0.75, h * 0.65);
        grad.addColorStop(0, 'rgba(196, 181, 253, 0.92)');
        grad.addColorStop(0.55, 'rgba(224, 242, 254, 0.92)');
        grad.addColorStop(1, 'rgba(103, 232, 249, 0.92)');

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${fontSize}px "Oswald", "Syne", sans-serif`;
        ctx.fillStyle = grad;
        const lineGap = fontSize * 1.1;
        const startY = h * 0.5 - ((lines.length - 1) * lineGap) / 2;
        lines.forEach((line, idx) => {
          ctx.fillText(line, w * 0.5, startY + idx * lineGap, cw * 0.94);
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [palette.primary, palette.accent, vibeEnergy, track, isPlaying, beatSync, particleDensity, reducedMotion, performanceMode, profile]);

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
