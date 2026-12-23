import { memo, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Navigation, Pause, Play, Sparkles } from 'lucide-react';
import { LyricMotifArt } from '@/features/lyrics/LyricMotifArt';
import { MapTopologySvg } from '@/features/lyrics/MapTopologySvg';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { formatDuration } from '@/utils/format';
import {
  analyzeLineSemantics,
  analyzeSongLyricIdentity,
  buildNeonArchetypeSequence,
  type AmbientCanvasEffect,
  type LyricMotif,
  type NeonCardArchetype,
} from '@/utils/lyricDirector';
import { useSyncedLyricProgress } from '@/utils/lyricTimeline';
import { AlbumAtmosphere, KineticWords as WordHighlightText, LuxeCard } from '@/features/lyrics/neonPremium';

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

function pointOnRoundedRect(
  dist: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  rx: number
): { x: number; y: number } {
  const r = Math.min(rx, rw * 0.45, rh * 0.45);
  const topLen = rw - 2 * r;
  const sideLen = rh - 2 * r;
  const arcLen = (Math.PI * r) / 2;
  const perim = 2 * topLen + 2 * sideLen + 4 * arcLen;
  let d = ((dist % perim) + perim) % perim;

  if (d <= topLen) return { x: x0 + r + d, y: y0 };
  d -= topLen;
  if (d <= arcLen) {
    const a = -Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    return { x: x0 + rw - r + Math.cos(a) * r, y: y0 + r + Math.sin(a) * r };
  }
  d -= arcLen;
  if (d <= sideLen) return { x: x0 + rw, y: y0 + r + d };
  d -= sideLen;
  if (d <= arcLen) {
    const a = (d / arcLen) * (Math.PI / 2);
    return { x: x0 + rw - r + Math.cos(a) * r, y: y0 + rh - r + Math.sin(a) * r };
  }
  d -= arcLen;
  if (d <= topLen) return { x: x0 + rw - r - d, y: y0 + rh };
  d -= topLen;
  if (d <= arcLen) {
    const a = Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    return { x: x0 + r + Math.cos(a) * r, y: y0 + rh - r + Math.sin(a) * r };
  }
  d -= arcLen;
  if (d <= sideLen) return { x: x0, y: y0 + rh - r - d };
  d -= sideLen;
  const a = Math.PI + (d / arcLen) * (Math.PI / 2);
  return { x: x0 + r + Math.cos(a) * r, y: y0 + r + Math.sin(a) * r };
}

function getRoundedRectPerimeter(rw: number, rh: number, rx: number): number {
  const r = Math.min(rx, rw * 0.45, rh * 0.45);
  return 2 * (rw - 2 * r) + 2 * (rh - 2 * r) + 2 * Math.PI * r;
}

function traceRoundedRectSegment(
  ctx: CanvasRenderingContext2D,
  startDist: number,
  endDist: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  rx: number
) {
  const steps = 42;
  const span = endDist - startDist;
  const p0 = pointOnRoundedRect(startDist, x0, y0, rw, rh, rx);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i <= steps; i++) {
    const pt = pointOnRoundedRect(startDist + (span * i) / steps, x0, y0, rw, rh, rx);
    ctx.lineTo(pt.x, pt.y);
  }
}

function getMotifPillColor(motif: LyricMotif): string {
  if (motif === 'heart-love') return '#FB7185';
  if (motif === 'rain-storm' || motif === 'moon-eclipse') return '#38BDF8';
  if (motif === 'fire-flame' || motif === 'money-action') return '#F59E0B';
  return '#22C55E';
}

export const NeonCardsStage = memo(function NeonCardsStage() {
  const {
    lyrics,
    isLoading,
    track,
    lines,
    activeLineIndex,
    activeWordIndex,
    liveMs,
    seekToLine,
  } = useSyncedLyricProgress({ trackLineProgress: false });

  const isPlaying = useCleflyricStore((s) => s.playback.isPlaying);
  const palette = useCleflyricStore((s) => s.palette);
  const vibe = useCleflyricStore((s) => s.vibe);
  const beatSync = useCleflyricStore((s) => s.beatSync);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const animationIntensity = useCleflyricStore((s) => s.settings.animationIntensity);
  const metadataReactivity = useCleflyricStore((s) => s.settings.metadataReactivity);
  const hideHud = useCleflyricStore(selectShouldHideFullscreenHud);
  const effectiveIntensity = reducedMotion ? 0 : animationIntensity * (metadataReactivity === 'calm' ? 0.6 : 1);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const identity = useMemo(
    () => analyzeSongLyricIdentity(track, lines, palette, vibe),
    [track, lines, palette, vibe]
  );

  const archetypeSeq = useMemo(
    () => buildNeonArchetypeSequence(lines, track, identity),
    [lines, track, identity]
  );

  const activeLine = lines[activeLineIndex] ?? null;
  const prevLine = activeLineIndex > 0 ? lines[activeLineIndex - 1] : null;
  const lineSem = useMemo(
    () => analyzeLineSemantics(activeLine, track, identity),
    [activeLine, track, identity]
  );

  const lineIntensityRef = useRef(lineSem.intensity);
  lineIntensityRef.current = lineSem.intensity;

  const ambientEffectRef = useRef<AmbientCanvasEffect>(lineSem.ambientEffect);
  ambientEffectRef.current = lineSem.ambientEffect;

  // 60fps OLED Neon Bezel + Beat-Reactive Lyric Ambient Particles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = canvas.clientWidth || 1200;
    let h = canvas.clientHeight || 720;
    const dprCap = performanceMode === 'low' ? 1 : performanceMode === 'balanced' ? 1.25 : 1.75;
    let dpr = Math.min(window.devicePixelRatio || 1, dprCap);

    const resize = () => {
      w = canvas.clientWidth || 1200;
      h = canvas.clientHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const particleCount = performanceMode === 'low' ? 18 : performanceMode === 'balanced' ? 32 : 48;
    const particles: AmbientParticle[] = Array.from({ length: particleCount }, (_, i) => ({
      x: ((i * 97) % 100) / 100,
      y: ((i * 53) % 100) / 100,
      vx: 0.015 + (i % 5) * 0.008,
      vy: 0.06 + (i % 7) * 0.025,
      size: 1.5 + (i % 4) * 1.1,
      alpha: 0.25 + (i % 5) * 0.12,
      phase: i * 0.72,
    }));

    const [pr, pg, pb] = identity.neonRgb;
    const [ar, ag, ab] = identity.neonSecondaryRgb;

    let rafId = 0;
    let lastNow = performance.now();
    let surgePhase = 0;
    let elapsed = 0;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const frame = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      elapsed += dt;

      const audio = beatSync ? audioEngine.sample(dt, vibe.energy, track?.id, isPlaying) : null;
      const bp = reducedMotion || !audio ? 0 : (audio.beatPulse * 0.72 + audio.bass * 0.28) * effectiveIntensity;
      const lineBoost = lineIntensityRef.current;
      const effect = ambientEffectRef.current;

      if (!reducedMotion) {
        const speed = (isPlaying ? 0.17 + bp * 0.44 : 0.06) * (0.85 + lineBoost * 0.22) * Math.max(0.25, effectiveIntensity);
        surgePhase = (surgePhase + dt * speed) % 1;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Centered radial song-world aura breathing behind the active card
      const centerGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.48,
        10,
        w * 0.5,
        h * 0.48,
        Math.min(w, h) * 0.56
      );
      centerGrad.addColorStop(
        0,
        `rgba(${pr}, ${pg}, ${pb}, ${((0.12 + bp * 0.14) * lineBoost).toFixed(3)})`
      );
      centerGrad.addColorStop(
        0.55,
        `rgba(${ar}, ${ag}, ${ab}, ${((0.04 + bp * 0.06) * lineBoost).toFixed(3)})`
      );
      centerGrad.addColorStop(1, 'rgba(2, 2, 4, 0)');
      ctx.fillStyle = centerGrad;
      ctx.fillRect(0, 0, w, h);

      // Layer 1B: 7 Beat-Reactive Ambient Lyric Graphic Systems (underneath bezel & card)
      if (!reducedMotion) {
        const speedMult = isPlaying ? 1 + bp * 1.4 : 0.35;
        ctx.save();

        if (effect === 'rain') {
          ctx.lineCap = 'round';
          for (const p of particles) {
            p.x = (p.x - p.vx * 0.22 * dt * speedMult + 1) % 1;
            p.y = (p.y + p.vy * 4.2 * dt * speedMult) % 1;
            const px = p.x * w;
            const py = p.y * h;
            ctx.strokeStyle = `rgba(${pr}, ${pg}, ${pb}, ${(p.alpha * (0.65 + bp * 0.55)).toFixed(3)})`;
            ctx.lineWidth = 1.2 + (p.size * 0.15);
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px - 7, py + 18 + bp * 14);
            ctx.stroke();
          }
        } else if (effect === 'embers') {
          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.y = (p.y - p.vy * 1.45 * dt * speedMult + 1) % 1;
            p.x = (p.x + Math.sin(elapsed * 2.4 + p.phase) * 0.04 * dt + 1) % 1;
            const px = p.x * w;
            const py = p.y * h;
            const [er, eg, eb] = i % 2 === 0 ? [pr, pg, pb] : [ar, ag, ab];
            ctx.fillStyle = `rgba(${er}, ${eg}, ${eb}, ${(0.4 + bp * 0.5).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, p.size * (0.7 + bp * 0.65), 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (effect === 'stars') {
          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const tw = 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 1.8 + p.phase));
            const px = p.x * w;
            const py = p.y * h;
            ctx.fillStyle = `rgba(255, 255, 255, ${(tw * (0.45 + bp * 0.45)).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, p.size * 0.55, 0, Math.PI * 2);
            ctx.fill();
            // Periodic shooting star on strong beat
            if (i < 2 && bp > 0.42) {
              const sx = ((p.x + elapsed * 0.35) % 1) * w;
              const sy = ((p.y + elapsed * 0.15) % 0.6) * h;
              ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${(bp * 0.75).toFixed(3)})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(sx - 48, sy - 22);
              ctx.stroke();
            }
          }
        } else if (effect === 'bokeh') {
          for (let i = 0; i < 20; i++) {
            const p = particles[i];
            p.x = (p.x + Math.cos(elapsed * 0.4 + p.phase) * 0.015 * dt + 1) % 1;
            p.y = (p.y + Math.sin(elapsed * 0.35 + p.phase) * 0.015 * dt + 1) % 1;
            const px = p.x * w;
            const py = p.y * h;
            const r = (18 + p.size * 8) * (1 + bp * 0.28);
            const [br, bg, bb] = i % 2 === 0 ? [pr, pg, pb] : [ar, ag, ab];
            ctx.fillStyle = `rgba(${br}, ${bg}, ${bb}, ${(0.07 + bp * 0.07).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, r, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (effect === 'waves') {
          for (let wi = 0; wi < 3; wi++) {
            const [wr, wg, wb] = wi === 1 ? [ar, ag, ab] : [pr, pg, pb];
            ctx.strokeStyle = `rgba(${wr}, ${wg}, ${wb}, ${(0.22 + bp * 0.25).toFixed(3)})`;
            ctx.lineWidth = 2 + wi * 0.6;
            ctx.beginPath();
            const baseY = h * (0.72 + wi * 0.07);
            for (let x = 16; x <= w - 16; x += 24) {
              const y =
                baseY +
                Math.sin(x * 0.008 + elapsed * (1.8 + wi * 0.5) + wi) * (14 + bp * 26);
              if (x === 16) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
        } else if (effect === 'grid-eq') {
          const barCount = 34;
          const barW = (w - 64) / barCount;
          for (let bi = 0; bi < barCount; bi++) {
            const wave = Math.abs(Math.sin(elapsed * 4.2 + bi * 0.45));
            const bh = (12 + wave * 42) * (0.55 + bp * 1.15);
            const bx = 32 + bi * barW;
            const [er, eg, eb] = bi % 2 === 0 ? [pr, pg, pb] : [ar, ag, ab];
            ctx.fillStyle = `rgba(${er}, ${eg}, ${eb}, ${(0.22 + bp * 0.28).toFixed(3)})`;
            ctx.fillRect(bx, h - 18 - bh, Math.max(3, barW * 0.45), bh);
          }
        } else if (effect === 'shards') {
          for (let i = 0; i < 24; i++) {
            const p = particles[i];
            p.y = (p.y - p.vy * 0.55 * dt * speedMult + 1) % 1;
            const px = p.x * w;
            const py = p.y * h;
            const rot = elapsed * 0.9 + p.phase;
            const rad = 5 + p.size * 2.5 + bp * 4;
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(rot);
            ctx.strokeStyle = `rgba(${i % 2 === 0 ? pr : ar}, ${i % 2 === 0 ? pg : ag}, ${i % 2 === 0 ? pb : ab}, ${(0.3 + bp * 0.35).toFixed(3)})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(0, -rad);
            ctx.lineTo(rad * 0.65, 0);
            ctx.lineTo(0, rad);
            ctx.lineTo(-rad * 0.65, 0);
            ctx.closePath();
            ctx.stroke();
            ctx.restore();
          }
        }

        ctx.restore();
      }

      // Layer 1C: Soft Diffused Screen-Edge Ambilight (zero hard lines)
      const offInset = -10;
      const rw = Math.max(40, w - offInset * 2);
      const rh = Math.max(40, h - offInset * 2);
      const rx = 28;

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Subtle continuous soft edge glow spilling inward from outside the viewport
      ctx.beginPath();
      ctx.roundRect(offInset, offInset, rw, rh, rx);
      ctx.shadowColor = `rgba(${pr}, ${pg}, ${pb}, ${(0.48 + bp * 0.28).toFixed(3)})`;
      ctx.shadowBlur = 42 + bp * 34 * lineBoost;
      ctx.strokeStyle = `rgba(${pr}, ${pg}, ${pb}, 0.28)`;
      ctx.lineWidth = 10;
      ctx.stroke();

      if (!reducedMotion) {
        const perim = getRoundedRectPerimeter(rw, rh, rx);
        const surgeLen = perim * (0.2 + bp * 0.08 * lineBoost);

        for (let si = 0; si < 3; si++) {
          const headDist = ((surgePhase + si / 3) % 1) * perim;
          const tailDist = headDist - surgeLen;
          const [sr, sg, sb] = si % 2 === 0 ? [pr, pg, pb] : [ar, ag, ab];

          // Smooth tapered radial glow pools hugging the edge (5 overlapping steps)
          const washSteps = 5;
          for (let wi = 0; wi < washSteps; wi++) {
            const frac = wi / (washSteps - 1); // 0 = tail, 1 = head
            const envelope = Math.sin(frac * Math.PI);
            const pt = pointOnRoundedRect(tailDist + surgeLen * frac, 0, 0, w, h, 0);
            const bloomR = (140 + envelope * 90) * (1 + bp * 0.35);
            const alpha = (0.04 + envelope * (0.12 + bp * 0.14)) * Math.min(1.2, lineBoost);

            const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, bloomR);
            grad.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, ${alpha.toFixed(3)})`);
            grad.addColorStop(0.45, `rgba(${sr}, ${sg}, ${sb}, ${(alpha * 0.42).toFixed(3)})`);
            grad.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, bloomR, 0, Math.PI * 2);
            ctx.fill();
          }

          // Off-screen soft Gaussian shadow surge spilling gently across the edge
          ctx.lineCap = 'round';
          traceRoundedRectSegment(ctx, tailDist, headDist, offInset, offInset, rw, rh, rx);
          ctx.shadowColor = `rgba(${sr}, ${sg}, ${sb}, ${(0.72 + bp * 0.28).toFixed(3)})`;
          ctx.shadowBlur = 48 + bp * 36;
          ctx.strokeStyle = `rgba(${sr}, ${sg}, ${sb}, 0.45)`;
          ctx.lineWidth = 12;
          ctx.stroke();

          // Warm luminous core bloom (strictly off-screen so only soft aura enters the frame)
          traceRoundedRectSegment(
            ctx,
            headDist - surgeLen * 0.45,
            headDist,
            offInset,
            offInset,
            rw,
            rh,
            rx
          );
          ctx.shadowColor = `rgba(255, 255, 255, ${(0.5 + bp * 0.3).toFixed(3)})`;
          ctx.shadowBlur = 28 + bp * 20;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 8;
          ctx.stroke();
        }
      }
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
  }, [
    beatSync,
    vibe.energy,
    track?.id,
    isPlaying,
    reducedMotion,
    performanceMode,
    effectiveIntensity,
    identity.neonRgb,
    identity.neonSecondaryRgb,
  ]);

  const archetype: NeonCardArchetype = archetypeSeq[activeLineIndex] ?? 'transit-pass';

  const shouldShowStackedPrev =
    Boolean(prevLine) &&
    (archetype === 'confirm-sheet' || archetype === 'imessage-stack' || archetype === 'heart-pill');

  const safePadding = hideHud ? 'pt-8 pb-8' : 'pt-14 pb-32';
  const progressRatio = track?.durationMs ? Math.min(1, Math.max(0, liveMs / track.durationMs)) : 0;

  const confirmCaption =
    lineSem.motif === 'money-action'
      ? `Pay ${track?.artist || 'Artist'}`
      : lineSem.motif === 'road-location'
        ? `Confirm • ${lineSem.gpsTarget}`
        : `From ${track?.artist || 'Artist'}`;

  const heartHex = getMotifPillColor(lineSem.motif);

  return (
    <div className="relative h-full w-full overflow-hidden bg-black select-none antialiased">
      <AlbumAtmosphere src={track?.albumArtUrl} accent={identity.accentHex} />

      {/* Layer 1: Beat-Reactive Ambient Lyric Graphics + OLED Neon Bezel */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      />

      {/* Layer 2: Center Stage — Rotating Dark iOS Cards */}
      <div
        className={`relative z-20 flex h-full w-full flex-col items-center justify-center px-6 sm:px-10 ${safePadding}`}
      >
        {!track ? (
          <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/45">
            Play any track to illuminate Neon Cards
          </p>
        ) : isLoading ? (
          <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/50">
            Syncing neon cards...
          </p>
        ) : !activeLine ? (
          <motion.div
            key={`fallback-${track.id}`}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 26 }}
            className="w-full max-w-[360px] rounded-[32px] border border-white/15 bg-white/[0.06] p-6 shadow-[0_50px_120px_-30px_rgba(0,0,0,0.95)] backdrop-blur-3xl"
          >
            <div className="mb-5 flex items-center justify-between text-xs font-medium text-white/55">
              <span>Now Playing</span>
              <span
                className="inline-flex items-center gap-1"
                style={{ color: identity.accentHex }}
              >
                <Sparkles className="h-3 w-3" />
                {identity.worldLabel}
              </span>
            </div>

            {track.albumArtUrl ? (
              <div className="mb-5 overflow-hidden rounded-2xl ring-1 ring-white/12 shadow-2xl">
                <img
                  src={track.albumArtUrl}
                  alt={track.album}
                  className="aspect-square w-full object-cover"
                />
              </div>
            ) : (
              <div className="mb-5 overflow-hidden rounded-2xl ring-1 ring-white/10">
                <LyricMotifArt
                  subject={lineSem.subject}
                  accentHex={identity.accentHex}
                  secondaryHex={identity.secondaryHex}
                  seed={identity.seed}
                  className="aspect-square w-full"
                />
              </div>
            )}

            <div className="mb-4 text-center">
              <h2 className="truncate font-sans text-lg font-bold tracking-tight text-white">
                {track.title}
              </h2>
              <p className="mt-0.5 truncate text-xs text-white/55">{track.artist}</p>
            </div>

            <div className="space-y-2">
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full w-full origin-left rounded-full transition-transform duration-150 will-change-transform"
                  style={{
                    transform: `scaleX(${progressRatio})`,
                    background: `linear-gradient(90deg, ${identity.accentHex}, ${identity.secondaryHex})`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-white/45">
                <span>{formatDuration(liveMs)}</span>
                <span className="inline-flex items-center gap-1 text-white/70">
                  {isPlaying ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
                  {lyrics?.notice ? 'Instrumental / No Synced Text' : 'Live'}
                </span>
                <span>{formatDuration(track.durationMs)}</span>
              </div>
            </div>
          </motion.div>
        ) : (
          <div className="relative flex w-full max-w-[640px] flex-col items-center justify-center">
            <AnimatePresence>
              {shouldShowStackedPrev && prevLine && (
                <motion.div
                  key={`prev-stack-${prevLine.lineIndex}`}
                  initial={{ opacity: 0, y: -40, scale: 0.94 }}
                  animate={{ opacity: 0.3, y: -16, scale: 0.9 }}
                  exit={{ opacity: 0, y: -32, scale: 0.86 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => seekToLine(prevLine.startMs)}
                  className="pointer-events-auto mb-1 w-[88%] max-w-[420px] cursor-pointer truncate rounded-2xl border border-white/10 bg-[#14141a]/90 px-4 py-2.5 text-center text-xs font-medium text-white/75 shadow-xl"
                >
                  {prevLine.text}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={`neon-card-${activeLine.lineIndex}-${archetype}`}
                initial={
                  reducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 16, scale: 0.96 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  reducedMotion
                    ? { opacity: 0, transition: { duration: 0.08 } }
                    : { opacity: 0, y: -12, scale: 0.97, transition: { duration: 0.1 } }
                }
                transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
                onClick={() => seekToLine(activeLine.startMs)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    seekToLine(activeLine.startMs);
                  }
                }}
                aria-label={`Jump to lyric: ${activeLine.text}`}
                className="w-full cursor-pointer rounded-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <LuxeCard accent={identity.accentHex} still={reducedMotion} bare={archetype === 'mesh-card'}>
                {archetype === 'transit-pass' && (
                  <div className="overflow-hidden">
                    <div className="relative h-44 w-full overflow-hidden border-b border-white/10 bg-[#0d0e14]">
                      <MapTopologySvg
                        topology={identity.mapTopology}
                        bgColor="#0d0e14"
                        featureColor="#162033"
                        roadColor="#262b3d"
                        secondaryRoadColor="#1b2030"
                        routeColor={identity.accentHex}
                        variant="transit-mini"
                        reducedMotion={reducedMotion}
                        className="h-full w-full"
                      />
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div
                          className="h-11 w-11 rounded-full p-0.5 ring-2 ring-white/80 shadow-2xl"
                          style={{ boxShadow: `0 0 24px ${identity.accentHex}` }}
                        >
                          <LyricMotifArt
                            subject={lineSem.subject}
                            accentHex={identity.accentHex}
                            secondaryHex={identity.secondaryHex}
                            variant="badge"
                            seed={identity.seed + activeLine.lineIndex}
                            className="h-full w-full"
                          />
                        </div>
                      </div>
                      <div className="absolute top-3 left-4 flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-md">
                        <Navigation className="h-2.5 w-2.5" style={{ color: identity.accentHex }} />
                        <span>{identity.mapRegion.city}</span>
                      </div>
                      <div className="absolute top-3 right-4 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/85 backdrop-blur-md">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: identity.accentHex }}
                        />
                        <span>{lineSem.subjectLabel}</span>
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-4 px-6 py-5">
                      <div className="min-w-0 flex-1">
                        <p className="text-[clamp(1.5rem,3.2vw,2.125rem)] font-bold leading-[1.12] tracking-[-0.02em] text-white">
                          <WordHighlightText
                            words={activeLine.words}
                            activeWordIndex={activeWordIndex}
                            inactiveClassName="text-white/45"
                            activeClassName="text-white"
                          />
                        </p>
                        <p className="mt-2 truncate text-xs text-white/50">
                          {identity.mapRegion.landmark} &bull; {track.artist}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[11px] font-semibold text-white/90">
                        {identity.mapRegion.routeCodeA}
                      </span>
                    </div>
                  </div>
                )}

                {archetype === 'confirm-sheet' && (
                  <div className="p-8 sm:p-10">
                    <div className="mb-3 flex items-center justify-between gap-2 text-xs text-white/55">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <LyricMotifArt
                          subject={lineSem.subject}
                          accentHex={identity.accentHex}
                          secondaryHex={identity.secondaryHex}
                          variant="badge"
                          seed={identity.seed + activeLine.lineIndex}
                          className="h-7 w-7 shrink-0 ring-1 ring-white/20"
                        />
                        <span className="truncate font-medium">{confirmCaption}</span>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-white/90"
                        style={{ backgroundColor: `${identity.accentHex}33` }}
                      >
                        {lineSem.subjectLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-5">
                      <p className="flex-1 text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-[1.08] tracking-[-0.025em] text-white">
                        <WordHighlightText
                          words={activeLine.words}
                          activeWordIndex={activeWordIndex}
                          inactiveClassName="text-white/45"
                          activeClassName="text-white"
                        />
                      </p>

                      <div className="flex shrink-0 flex-col items-center gap-1.5">
                        <div
                          className="relative flex h-14 w-14 items-center justify-center rounded-full border-2"
                          style={{
                            borderColor: identity.accentHex,
                            backgroundColor: `${identity.accentHex}22`,
                            boxShadow: `0 0 24px ${identity.accentHex}66`,
                          }}
                        >
                          <svg viewBox="0 0 36 36" className="h-8 w-8" aria-hidden="true">
                            <motion.path
                              d="M9 18.5 L15.5 24.5 L27 12"
                              fill="none"
                              stroke={identity.secondaryHex}
                              strokeWidth="3.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              initial={{ pathLength: reducedMotion ? 1 : 0 }}
                              animate={{ pathLength: 1 }}
                              transition={{ duration: 0.45, ease: 'easeOut' }}
                            />
                          </svg>
                        </div>
                        <span
                          className="text-[11px] font-medium"
                          style={{ color: identity.accentHex }}
                        >
                          Done
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {archetype === 'imessage-stack' && (
                  <div className="flex flex-col gap-4 p-7 sm:p-8">
                    {prevLine && (
                      <div className="self-start max-w-[82%] rounded-[20px] rounded-bl-[6px] bg-[#26262a] px-4 py-2.5 text-sm font-medium text-white/80">
                        {prevLine.text}
                      </div>
                    )}
                    <div
                      className="self-end max-w-[92%] overflow-hidden rounded-[22px] rounded-br-[6px] p-2"
                      style={{
                        background: `linear-gradient(135deg, ${identity.accentHex}, ${identity.secondaryHex})`,
                        boxShadow: `0 12px 34px ${identity.accentHex}55`,
                      }}
                    >
                      <div className="relative mb-2 h-20 w-full overflow-hidden rounded-2xl border border-white/20">
                        <LyricMotifArt
                          subject={lineSem.subject}
                          accentHex={identity.accentHex}
                          secondaryHex={identity.secondaryHex}
                          variant="thumb"
                          tileVariant={0}
                          seed={identity.seed + activeLine.lineIndex}
                          className="h-full w-full !rounded-none"
                        />
                        <span className="absolute bottom-1.5 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-sm">
                          {lineSem.subjectLabel}
                        </span>
                      </div>
                      <p className="px-3 pb-2 text-right text-xl sm:text-2xl font-semibold leading-snug tracking-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.38)]">
                        <WordHighlightText
                          words={activeLine.words}
                          activeWordIndex={activeWordIndex}
                          inactiveClassName="text-white/70"
                          activeClassName="text-white"
                        />
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pr-1 text-[10px] font-medium text-white/45">
                      <span>Delivered &bull; {identity.worldLabel}</span>
                      <span>&bull;</span>
                      <span className="font-mono">{formatDuration(liveMs)}</span>
                    </div>
                  </div>
                )}

                {archetype === 'heart-pill' && (
                  <div className="flex flex-col items-center gap-7 px-8 py-10 text-center">
                    <div className="flex items-center gap-4">
                      <motion.div
                        animate={reducedMotion ? undefined : { scale: [1, 1.12, 1] }}
                        transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                        className="h-14 w-14 shrink-0 rounded-full p-0.5"
                        style={{
                          backgroundColor: `${heartHex}28`,
                          boxShadow: `0 0 26px ${heartHex}66`,
                        }}
                      >
                        <LyricMotifArt
                          subject={lineSem.subject}
                          accentHex={identity.accentHex}
                          secondaryHex={identity.secondaryHex}
                          variant="badge"
                          seed={identity.seed + activeLine.lineIndex}
                          className="h-full w-full"
                        />
                      </motion.div>
                      <p className="text-left text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-[1.08] tracking-[-0.025em] text-white">
                        <WordHighlightText
                          words={activeLine.words}
                          activeWordIndex={activeWordIndex}
                          inactiveClassName="text-white/45"
                          activeClassName="text-white"
                        />
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div
                        className="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold text-black"
                        style={{
                          backgroundColor: heartHex,
                          boxShadow: `0 6px 22px ${heartHex}55`,
                        }}
                      >
                        <span className="h-2 w-2 rounded-full bg-black/80" />
                        <span className="font-mono tabular-nums">{formatDuration(liveMs)}</span>
                      </div>
                      <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/80">
                        {lineSem.subjectLabel}
                      </span>
                    </div>
                  </div>
                )}

                {archetype === 'mesh-card' && (
                  <div className="relative flex flex-col gap-3">
                    <div
                      className="relative overflow-hidden rounded-[26px] border border-white/18 p-7 shadow-[0_28px_80px_rgba(0,0,0,0.9)]"
                      style={{
                        background: `linear-gradient(135deg, ${identity.accentHex}aa 0%, #0d0d16 54%, ${identity.secondaryHex}aa 100%)`,
                      }}
                    >
                      <LyricMotifArt
                        subject={lineSem.subject}
                        accentHex={identity.accentHex}
                        secondaryHex={identity.secondaryHex}
                        albumArtUrl={track.albumArtUrl}
                        variant="hero"
                        seed={identity.seed + activeLine.lineIndex}
                        className="pointer-events-none !absolute inset-0 h-full w-full opacity-85"
                      />
                      {/* Clean center radial scrim for crisp legibility over rich illustration */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'radial-gradient(ellipse 85% 75% at 50% 50%, rgba(6,6,12,0.72) 0%, rgba(6,6,12,0.28) 100%)',
                        }}
                      />
                      <div className="relative z-10 flex min-h-[140px] flex-col items-center justify-center text-center">
                        <p className="text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-[1.08] tracking-[-0.025em] text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.75)]">
                          <WordHighlightText
                            words={activeLine.words}
                            activeWordIndex={activeWordIndex}
                            inactiveClassName="text-white/70"
                            activeClassName="text-white"
                          />
                        </p>
                        <p className="mt-3 text-sm font-medium text-white/70">
                          {track.artist}
                        </p>
                      </div>
                    </div>

                    <motion.div
                      initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.85, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={{ delay: 0.08, duration: 0.25 }}
                      className="self-end rounded-full px-4 py-1.5 text-xs font-semibold text-white shadow-lg"
                      style={{
                        backgroundColor: identity.accentHex,
                        boxShadow: `0 8px 24px ${identity.accentHex}66`,
                      }}
                    >
                      {lineSem.heroWord}
                    </motion.div>
                  </div>
                )}
                              </LuxeCard>
              </motion.div>
            </AnimatePresence>

                        <div className="mt-6 flex w-full max-w-[420px] items-center gap-3 text-[11px] tabular-nums text-white/45">
              <span>{formatDuration(liveMs)}</span>
              <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full origin-left rounded-full"
                  style={{ transform: `scaleX(${progressRatio})`, background: `linear-gradient(90deg, ${identity.accentHex}, #fff)` }}
                />
              </div>
              <span>{formatDuration(track.durationMs)}</span>
            </div>

            {lines[activeLineIndex + 1] && (
              <p
                onClick={() => seekToLine(lines[activeLineIndex + 1].startMs)}
                className="mt-8 max-w-full cursor-pointer truncate text-center text-lg font-semibold tracking-tight text-white/35 transition-[color,opacity] duration-200 hover:text-white/75"
              >
                {lines[activeLineIndex + 1].text}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
