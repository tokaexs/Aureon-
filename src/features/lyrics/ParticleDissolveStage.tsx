import { memo, useEffect, useMemo, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useSonoraStore } from '@/store/useSonoraStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { getSongThemeProfile } from '@/utils/songThemeProfile';
import { hexToRgb } from '@/utils/starBeat';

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
  const cw = Math.min(1100, Math.round(stageW * 0.78));
  const ch = Math.min(340, Math.round(stageH * 0.48));
  off.width = cw;
  off.height = ch;
  const octx = off.getContext('2d');
  if (!octx) return [];

  const lines = splitLyricLines(text.toUpperCase());
  const maxLen = Math.max(8, ...lines.map((l) => l.length));
  let fontSize = Math.min(88, Math.max(38, Math.round(cw / (maxLen * 0.56))));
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
  variant: string,
  flowAngle: number
): { x: number; y: number } {
  const cx = w * 0.5;
  const cy = h * 0.5;

  if (variant === 'vortex') {
    const ang = u * Math.PI * 4 + t * (0.28 + ribbon * 0.05) + ribbon * 1.57;
    const rad = Math.min(w, h) * (0.14 + u * 0.42) + vOffset * 0.8;
    return {
      x: cx + Math.cos(ang) * rad * 1.28,
      y: cy + Math.sin(ang) * rad * 0.78,
    };
  }

  if (variant === 'supernova') {
    const baseAng = ribbon * 1.57 + flowAngle + u * 1.35 + Math.sin(t * 0.4 + ribbon) * 0.35;
    const dist = u * Math.max(w, h) * 0.62;
    const perp = Math.sin(u * 6 - t * 0.7 + ribbon) * 28 + vOffset;
    return {
      x: cx + Math.cos(baseAng) * dist - Math.sin(baseAng) * perp,
      y: cy + Math.sin(baseAng) * dist + Math.cos(baseAng) * perp,
    };
  }

  // Flowing diagonal & sinusoidal cosmic stardust rivers matching reference
  const x = (u - 0.08) * w * 1.16;
  const waveA = Math.sin(u * 4.4 + t * (0.34 + ribbon * 0.06) + ribbon * 1.35) * (h * 0.17);
  const waveB = Math.cos(u * 2.5 - t * 0.28 + ribbon * 0.9) * (h * 0.11);
  const slope = (ribbon % 2 === 0 ? -0.32 : 0.24) * (u - 0.5) * h;
  const bandCenter = h * (0.22 + (ribbon % 4) * 0.18);
  return {
    x: x + Math.sin(u * 5 + t * 0.4 + ribbon) * 16,
    y: bandCenter + slope + waveA + waveB + vOffset,
  };
}

export const ParticleDissolveStage = memo(function ParticleDissolveStage() {
  const { lyrics, isLoading, track, activeIndex, seekToLine } = useSyncedLyricIndex();
  const palette = useSonoraStore((s) => s.palette);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);
  const beatSync = useSonoraStore((s) => s.beatSync);
  const particleDensity = useSonoraStore((s) => s.particleDensity);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const isPlaying = useSonoraStore((s) => s.playback.isPlaying);

  const profile = useMemo(
    () => getSongThemeProfile(track?.id, vibeEnergy),
    [track?.id, vibeEnergy]
  );

  const activeLine = lyrics?.lines[activeIndex];
  const prevLine = activeIndex > 0 ? lyrics?.lines[activeIndex - 1] : null;
  const nextLine = lyrics && activeIndex < lyrics.lines.length - 1 ? lyrics.lines[activeIndex + 1] : null;
  const displayPhrase = activeLine?.text || (track ? track.title : '');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phraseRef = useRef(displayPhrase);
  phraseRef.current = displayPhrase;
  const targetDirtyRef = useRef(true);

  useEffect(() => {
    targetDirtyRef.current = true;
  }, [displayPhrase, track?.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1200;
    let h = canvas.clientHeight || 720;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      w = canvas.clientWidth || 1200;
      h = canvas.clientHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      targetDirtyRef.current = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const density = Math.min(1.5, Math.max(0.5, particleDensity));
    const ambientCount = Math.round(1650 * density);
    const textPoolCount = Math.round(2800 * density);

    const ambient: AmbientParticle[] = Array.from({ length: ambientCount }, (_, i) => {
      // Cluster tightly near braided ribbon cores using summed uniforms for Gaussian falloff
      const g = (Math.random() + Math.random() + Math.random() - 1.5) * 0.85;
      const ribbon = i % 4;
      const spread = ribbon === 3 ? 165 : 58;
      return {
        u: Math.random(),
        vOffset: g * spread,
        speed: 0.032 + (i % 5) * 0.008 + Math.random() * 0.015,
        size: 0.65 + Math.pow(Math.random(), 2.4) * 2.1,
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

    // Luminous cosmic stardust palette tuned to cyan/indigo/violet starlight
    const accentRgb = track ? hexToRgb(palette.accent, [56, 210, 248]) : [56, 210, 248];
    const primaryRgb = track ? hexToRgb(palette.primary, [129, 98, 248]) : [129, 98, 248];
    const cols: Array<[number, number, number]> = [
      [
        Math.round(accentRgb[0] * 0.45 + 64 * 0.55),
        Math.round(accentRgb[1] * 0.45 + 216 * 0.55),
        Math.round(accentRgb[2] * 0.45 + 252 * 0.55),
      ],
      [
        Math.round(primaryRgb[0] * 0.55 + 124 * 0.45),
        Math.round(primaryRgb[1] * 0.55 + 102 * 0.45),
        Math.round(primaryRgb[2] * 0.55 + 246 * 0.45),
      ],
      [216, 238, 255],
    ];

    const rebuildTextTargets = () => {
      targetDirtyRef.current = false;
      const pts = sampleTextTargets(phraseRef.current, w, h, textPoolCount);
      for (let i = 0; i < textPool.length; i++) {
        const tp = textPool[i];
        if (tp.active && !reducedMotion) {
          // Dissolve outgoing word outward along cosmic stream wind
          const ang = profile.flowAngle + (Math.random() - 0.5) * 1.45;
          const spd = 140 + Math.random() * 260;
          tp.vx += Math.cos(ang) * spd;
          tp.vy += Math.sin(ang) * spd - 24;
        }
        if (i < pts.length) {
          tp.tx = pts[i].x;
          tp.ty = pts[i].y;
          tp.active = true;
          const xNorm = Math.max(0, Math.min(1, tp.tx / Math.max(1, w)));
          tp.assembleDelay = reducedMotion ? 0 : xNorm * 0.22;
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

    let rafId = 0;
    let lastNow = performance.now();
    let t = 0;
    let settleTimer = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      if (targetDirtyRef.current) {
        rebuildTextTargets();
        settleTimer = 0;
      }
      settleTimer += dt;

      const audio = beatSync ? audioEngine.sample(dt, vibeEnergy, track?.id, isPlaying) : null;
      const bp = reducedMotion || !audio ? 0 : audio.beatPulse * 0.7 + audio.bass * 0.3;
      t += dt * (reducedMotion ? 0.14 : 1 + bp * 1.15);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = 'rgba(4, 5, 14, 0.26)';
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'lighter';

      // Soft sweeping nebula ribbon glow under particle rivers
      const [c0r, c0g, c0b] = cols[0];
      const [c1r, c1g, c1b] = cols[1];
      for (let k = 0; k < 3; k++) {
        const u = 0.2 + k * 0.3;
        const rp = getRibbonPoint(u, k, 0, t, w, h, profile.particleVariant, profile.flowAngle);
        const rRad = Math.min(w, h) * (0.34 + bp * 0.06);
        const neb = ctx.createRadialGradient(rp.x, rp.y, 0, rp.x, rp.y, rRad);
        const [rr, gg, bb] = k % 2 === 0 ? [c0r, c0g, c0b] : [c1r, c1g, c1b];
        neb.addColorStop(0, `rgba(${rr},${gg},${bb},${(0.11 + bp * 0.06).toFixed(3)})`);
        neb.addColorStop(0.55, `rgba(${c1r},${c1g},${c1b},0.035)`);
        neb.addColorStop(1, 'rgba(4,5,14,0)');
        ctx.fillStyle = neb;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rRad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Moving cosmic stardust ribbon streams
      for (const p of ambient) {
        p.u += p.speed * (1 + bp * 0.75) * (reducedMotion ? 0.14 : 1) * dt;
        if (p.u > 1.08) p.u -= 1.16;

        const pt = getRibbonPoint(p.u, p.ribbon, p.vOffset, t, w, h, profile.particleVariant, profile.flowAngle);
        const px = pt.x + Math.sin(t * 1.2 + p.phase) * 5;
        const py = pt.y + Math.cos(t * 1.0 + p.phase) * 4;

        const tw = 0.55 + 0.45 * Math.sin(t * 1.9 + p.phase);
        const [r, g, b] = cols[p.colorSlot];
        ctx.fillStyle = `rgba(${r},${g},${b},${(p.alpha * tw * (0.72 + bp * 0.38)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size * (1 + bp * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }

      // Switch to normal blending so dense letter particles retain crisp cyan/lavender grain
      ctx.globalCompositeOperation = 'source-over';
      const spring = reducedMotion ? 22 : 11.5 + bp * 3.8;
      const damp = Math.exp(-6.0 * dt);
      for (let i = 0; i < textPool.length; i++) {
        const tp = textPool[i];
        if (tp.active) {
          if (settleTimer < tp.assembleDelay) {
            // Brief cosmic drift before wave-assembling onto letter targets left-to-right
            const ang = profile.flowAngle + Math.sin(t * 0.9 + tp.phase) * 0.6;
            tp.vx = tp.vx * 0.94 + Math.cos(ang) * 45 * dt;
            tp.vy = tp.vy * 0.94 + Math.sin(ang) * 35 * dt;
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
          tp.vx = tp.vx * 0.96 + Math.cos(ang) * 32 * dt;
          tp.vy = tp.vy * 0.96 + Math.sin(ang) * 24 * dt;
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
          // Blend smoothly across horizontal letterforms: lavender -> ice starlight -> glowing cyan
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
          ? Math.min(0.95, 0.78 + bp * 0.17)
          : Math.max(0.08, 0.24 * (0.5 + 0.5 * Math.sin(t + tp.phase)));
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, tp.size * (1 + bp * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw crisp accessible fallback text only when Reduced Motion is enabled
      if (reducedMotion && phraseRef.current.trim()) {
        const lines = splitLyricLines(phraseRef.current.toUpperCase());
        const cw = Math.min(1100, Math.round(w * 0.78));
        const ch = Math.min(340, Math.round(h * 0.48));
        const maxLen = Math.max(8, ...lines.map((l) => l.length));
        let fontSize = Math.min(88, Math.max(38, Math.round(cw / (maxLen * 0.56))));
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
  }, [palette.primary, palette.accent, vibeEnergy, track, isPlaying, beatSync, particleDensity, reducedMotion, profile]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#04050e] select-none">
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />

      {/* Clipped Huge Edge Ghost Lines matching reference */}
      {track && lyrics && lyrics.lines.length > 0 && (
        <div className="pointer-events-none relative z-10 flex h-full w-full items-center justify-between">
          {prevLine ? (
            <button
              type="button"
              onClick={() => seekToLine(prevLine.timeMs)}
              style={{ fontFamily: "'Oswald', 'Syne', sans-serif" }}
              className="pointer-events-auto -translate-x-10 max-w-[175px] truncate text-left text-5xl sm:text-7xl font-bold uppercase tracking-wider text-sky-200/18 hover:text-sky-200/40 transition-colors cursor-pointer bg-transparent border-0"
            >
              {prevLine.text}
            </button>
          ) : (
            <span />
          )}

          {nextLine && (
            <button
              type="button"
              onClick={() => seekToLine(nextLine.timeMs)}
              style={{ fontFamily: "'Oswald', 'Syne', sans-serif" }}
              className="pointer-events-auto translate-x-10 max-w-[175px] truncate text-right text-5xl sm:text-7xl font-bold uppercase tracking-wider text-sky-200/18 hover:text-sky-200/40 transition-colors cursor-pointer bg-transparent border-0"
            >
              {nextLine.text}
            </button>
          )}
        </div>
      )}

      {track && isLoading && (
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-3 text-white/60">
          <Sparkles className="h-7 w-7 text-cyan-300/60" />
          <p className="text-xs uppercase tracking-[0.28em]">Gathering stardust...</p>
        </div>
      )}
    </div>
  );
});
