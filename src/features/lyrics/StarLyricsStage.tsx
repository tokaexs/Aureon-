import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, Star } from 'lucide-react';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  subscribePlaybackClock,
} from '@/utils/playbackClock';

// Well-distributed constellation anchor slots (% of stage) so lyrics scatter organically without overlapping
const SCATTER_SLOTS: ReadonlyArray<{ x: number; y: number; rx: number; ry: number; speed: number; phase: number; curve: number }> = [
  { x: 24, y: 22, rx: 18, ry: 12, speed: 0.36, phase: 0.0, curve: -26 },
  { x: 74, y: 22, rx: 20, ry: 13, speed: 0.31, phase: 1.1, curve: 28 },
  { x: 50, y: 47, rx: 14, ry: 10, speed: 0.28, phase: 2.3, curve: -20 },
  { x: 22, y: 68, rx: 20, ry: 13, speed: 0.34, phase: 3.4, curve: 26 },
  { x: 76, y: 66, rx: 20, ry: 13, speed: 0.32, phase: 4.5, curve: -24 },
  { x: 46, y: 80, rx: 18, ry: 11, speed: 0.3, phase: 5.2, curve: 22 },
  { x: 32, y: 36, rx: 18, ry: 12, speed: 0.37, phase: 1.9, curve: -22 },
];

export const StarLyricsStage = memo(function StarLyricsStage() {
  const { data: lyrics, isLoading } = useLyricsQuery();
  const track = useSonoraStore((s) => s.playback.track);
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const demoControl = useSonoraStore((s) => s.demoControl);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const api = getElectronAPI();

  const [activeIndex, setActiveIndex] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const posMapRef = useRef<Map<number, { x: number; y: number }>>(new Map());

  useEffect(() => {
    posMapRef.current.clear();
  }, [lyrics?.trackId]);

  useEffect(() => {
    if (!lyrics || lyrics.lines.length === 0 || !lyrics.isSynced) {
      setActiveIndex(0);
      return;
    }

    const computeIndex = () => {
      const effectiveMs = getLiveProgressMs() + 250;
      let idx = 0;
      for (let i = 0; i < lyrics.lines.length; i++) {
        const t = lyrics.lines[i].timeMs;
        if (t !== null && effectiveMs >= t) {
          idx = i;
        }
      }
      setActiveIndex((prev) => (prev === idx ? prev : idx));
    };

    computeIndex();

    let rafId = 0;
    let lastCheck = 0;
    const loop = (now: number) => {
      if (now - lastCheck >= 120) {
        lastCheck = now;
        computeIndex();
      }
      if (getPlaybackClockSnapshot().isPlaying) {
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = 0;
      }
    };

    const kick = () => {
      computeIndex();
      if (rafId) cancelAnimationFrame(rafId);
      if (getPlaybackClockSnapshot().isPlaying) {
        rafId = requestAnimationFrame(loop);
      }
    };

    kick();
    const unsub = subscribePlaybackClock(kick);
    return () => {
      unsub();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [lyrics]);

  const visibleWindow = useMemo(() => {
    if (!lyrics || lyrics.lines.length === 0) return [];
    const total = lyrics.lines.length;
    const start = Math.max(0, activeIndex - 2);
    const end = Math.min(total - 1, activeIndex + 4);
    const slice: Array<{
      index: number;
      text: string;
      timeMs: number | null;
      slot: (typeof SCATTER_SLOTS)[number];
    }> = [];
    for (let i = start; i <= end; i++) {
      const slotIdx =
        i === activeIndex
          ? 2
          : i < activeIndex
            ? (i % 2 === 0 ? 0 : 1)
            : (3 + ((i - activeIndex - 1) % 4)) % SCATTER_SLOTS.length;
      slice.push({
        index: i,
        text: lyrics.lines[i].text,
        timeMs: lyrics.lines[i].timeMs,
        slot: SCATTER_SLOTS[slotIdx],
      });
    }
    return slice;
  }, [lyrics, activeIndex]);

  // Smooth damped glide + chasing orbital motion + 2D canvas constellation arcs (zero SVG DOM churn)
  useEffect(() => {
    if (visibleWindow.length === 0) return;

    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const ctx = canvas.getContext('2d');
    let stageW = stage.clientWidth || 800;
    let stageH = stage.clientHeight || 420;
    canvas.width = stageW;
    canvas.height = stageH;

    const ro = new ResizeObserver(() => {
      stageW = stage.clientWidth || 800;
      stageH = stage.clientHeight || 420;
      canvas.width = stageW;
      canvas.height = stageH;
    });
    ro.observe(stage);

    let rafId = 0;
    let phase = performance.now() * 0.001;
    let lastNow = performance.now();

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;

      const playing = getPlaybackClockSnapshot().isPlaying;
      const speedScale = reducedMotion ? 0.15 : playing ? 1.0 : 0.38;
      phase += dt * speedScale;

      const glideDamp = reducedMotion ? 1 : 1 - Math.exp(-3.4 * dt);
      const centers: Array<{ x: number; y: number; curve: number; index: number }> = [];

      for (let i = 0; i < visibleWindow.length; i++) {
        const item = visibleWindow[i];
        const wrapper = wrapperRefs.current.get(item.index);
        const s = item.slot;
        const t = phase * s.speed + s.phase;

        const dx = Math.sin(t) * s.rx + Math.cos(t * 0.52) * (s.rx * 0.45);
        const dy = Math.cos(t * 0.82) * s.ry + Math.sin(t * 0.44) * (s.ry * 0.35);

        const tx = (s.x / 100) * stageW + dx;
        const ty = (s.y / 100) * stageH + dy;

        let current = posMapRef.current.get(item.index);
        if (!current) {
          current = { x: tx + (s.x < 50 ? -24 : 24), y: ty + 24 };
          posMapRef.current.set(item.index, current);
        } else {
          current.x += (tx - current.x) * glideDamp;
          current.y += (ty - current.y) * glideDamp;
        }

        if (wrapper) {
          wrapper.style.transform = `translate3d(calc(-50% + ${current.x.toFixed(1)}px), calc(-50% + ${current.y.toFixed(1)}px), 0)`;
        }

        centers.push({
          x: current.x,
          y: current.y,
          curve: s.curve,
          index: item.index,
        });
      }

      const activeSet = new Set(visibleWindow.map((v) => v.index));
      for (const key of posMapRef.current.keys()) {
        if (!activeSet.has(key)) {
          posMapRef.current.delete(key);
        }
      }

      if (ctx) {
        ctx.clearRect(0, 0, stageW, stageH);
        for (let i = 0; i < centers.length - 1; i++) {
          const a = centers[i];
          const b = centers[i + 1];
          const touchesActive = a.index === activeIndex || b.index === activeIndex;

          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const cx = mx + Math.sin(phase * 0.4 + i) * 14;
          const cy = my + a.curve;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(cx, cy, b.x, b.y);
          if (!touchesActive) {
            ctx.setLineDash([3, 6]);
          }
          ctx.strokeStyle = touchesActive
            ? 'rgba(165, 210, 255, 0.38)'
            : 'rgba(147, 197, 253, 0.16)';
          ctx.lineWidth = touchesActive ? 1.3 : 0.85;
          ctx.stroke();

          // Traveling star spark along the Bezier arc
          const u = (phase * 0.28 + i * 0.23) % 1;
          const inv = 1 - u;
          const sx = inv * inv * a.x + 2 * inv * u * cx + u * u * b.x;
          const sy = inv * inv * a.y + 2 * inv * u * cy + u * u * b.y;
          const sparkAlpha = Math.sin(u * Math.PI) * (touchesActive ? 0.85 : 0.45);
          ctx.beginPath();
          ctx.arc(sx, sy, touchesActive ? 2.2 : 1.4, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(224, 242, 254, ${sparkAlpha.toFixed(2)})`;
          ctx.fill();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [visibleWindow, activeIndex, reducedMotion]);

  const handleLineClick = (timeMs: number | null) => {
    if (timeMs === null) return;
    if (isDemoMode) {
      demoControl('seek', timeMs);
    } else if (api) {
      void api.spotify.controlPlayback('seek', timeMs);
    }
  };

  if (!track || isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
        <Star className="h-7 w-7 text-sky-300/60 animate-pulse" />
        <p className="text-xs tracking-[0.25em] uppercase text-sky-200/60">
          {isLoading ? 'Aligning Stars...' : 'Stargazing'}
        </p>
      </div>
    );
  }

  if (!lyrics || lyrics.lines.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-6">
        <Sparkles className="h-8 w-8 text-sky-300/50 mb-3" />
        <p className="font-display text-lg text-white/80">{track.title}</p>
        <p className="text-xs text-sky-200/55 mt-1">
          Drift with the constellation — lyrics unavailable for this track.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      className="relative w-full h-full min-h-[340px] select-none overflow-hidden"
    >
      {/* Lightweight 2D canvas for curved constellation threads & sparks */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      {/* Scattered Drifting Lyric Stars */}
      <AnimatePresence mode="popLayout" initial={false}>
        {visibleWindow.map((item) => {
          const distance = Math.abs(item.index - activeIndex);
          const isActive = item.index === activeIndex;
          const opacity = isActive ? 1 : distance === 1 ? 0.64 : 0.32;
          const scale = isActive ? 1.06 : distance === 1 ? 0.94 : 0.86;

          return (
            <div
              key={`${lyrics.trackId}-${item.index}`}
              ref={(el) => {
                if (el) wrapperRefs.current.set(item.index, el);
                else wrapperRefs.current.delete(item.index);
              }}
              className="absolute top-0 left-0 will-change-transform"
            >
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.78 }}
                animate={{ opacity, scale }}
                exit={{ opacity: 0, scale: 0.75 }}
                transition={{
                  duration: 0.95,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onClick={() => handleLineClick(item.timeMs)}
                className={`group flex max-w-[85vw] items-center gap-3 text-left ${
                  item.timeMs !== null ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {/* Luminous Star Node with Static Celestial Halo */}
                <span className="relative flex shrink-0 items-center justify-center">
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute h-6 w-6 rounded-full border border-sky-300/35 bg-sky-300/15"
                    />
                  )}
                  <span
                    className={`relative rounded-full transition-colors duration-700 ${
                      isActive
                        ? 'h-3 w-3 bg-white shadow-[0_0_20px_rgba(147,197,253,1),0_0_36px_rgba(196,181,253,0.8)]'
                        : 'h-2 w-2 bg-sky-200/60 group-hover:bg-white'
                    }`}
                  />
                </span>

                <span
                  className={`font-display whitespace-nowrap truncate leading-snug tracking-wide transition-colors duration-700 ${
                    isActive
                      ? 'text-lg sm:text-xl xl:text-[26px] font-semibold text-white [text-shadow:0_0_22px_rgba(147,197,253,0.6)]'
                      : 'text-xs sm:text-sm font-normal text-sky-100/75 group-hover:text-white'
                  }`}
                >
                  {item.text || '···'}
                </span>
              </motion.button>
            </div>
          );
        })}
      </AnimatePresence>
    </div>
  );
});
