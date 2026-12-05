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
  syncPlaybackClock,
} from '@/utils/playbackClock';

// Lines flow diagonally from lower-right -> centre -> upper-left inside the safe stage bounds.
const PAST_SLOTS: ReadonlyArray<{ x: number; y: number; sway: number; curve: number }> = [
  { x: 30, y: 18, sway: 5, curve: -22 },
  { x: 26, y: 31, sway: 4, curve: 18 },
];
const ACTIVE_SLOT = { x: 50, y: 47, sway: 3, curve: -16 } as const;
const UPCOMING_SLOTS: ReadonlyArray<{ x: number; y: number; sway: number; curve: number }> = [
  { x: 68, y: 63, sway: 5, curve: 24 },
  { x: 44, y: 74, sway: 4, curve: -20 },
  { x: 70, y: 84, sway: 5, curve: 20 },
  { x: 36, y: 90, sway: 4, curve: -18 },
];

const RING_R = 11;
const RING_C = 2 * Math.PI * RING_R;
const EASE = [0.22, 1, 0.36, 1] as const;

interface BackdropStar { x: number; y: number; r: number; phase: number; speed: number; warm: boolean }

function makeBackdrop(count: number): BackdropStar[] {
  let a = 90210;
  const rnd = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, () => ({
    x: rnd(), y: rnd(), r: 0.35 + Math.pow(rnd(), 3) * 1.7, phase: rnd() * 6.283, speed: 0.25 + rnd() * 0.6, warm: rnd() > 0.82,
  }));
}

interface Props {
  /** Paint a soft starfield + aura behind the lyrics. Turn off when a 3D scene already fills the background. */
  withBackdrop?: boolean;
}

export const StarLyricsStage = memo(function StarLyricsStage({ withBackdrop = false }: Props) {
  const { data: lyrics, isLoading } = useLyricsQuery();
  const track = useSonoraStore((s) => s.playback.track);
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const demoControl = useSonoraStore((s) => s.demoControl);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const api = getElectronAPI();

  const [activeIndex, setActiveIndex] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringRef = useRef<SVGCircleElement | null>(null);
  const wrapperRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const widthMapRef = useRef<Map<number, number>>(new Map());
  const posMapRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const backdrop = useMemo(() => (withBackdrop ? makeBackdrop(80) : []), [withBackdrop]);

  useEffect(() => {
    posMapRef.current.clear();
    widthMapRef.current.clear();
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
        if (t !== null && effectiveMs >= t) idx = i;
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
      rafId = getPlaybackClockSnapshot().isPlaying ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => {
      computeIndex();
      if (rafId) cancelAnimationFrame(rafId);
      if (getPlaybackClockSnapshot().isPlaying) rafId = requestAnimationFrame(loop);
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
      index: number; text: string; timeMs: number | null;
      slot: { x: number; y: number; sway: number; curve: number };
    }> = [];
    for (let i = start; i <= end; i++) {
      const diff = i - activeIndex;
      const slot =
        diff === 0 ? ACTIVE_SLOT
          : diff < 0 ? PAST_SLOTS[(Math.abs(diff) - 1) % PAST_SLOTS.length]
            : UPCOMING_SLOTS[(diff - 1) % UPCOMING_SLOTS.length];
      slice.push({ index: i, text: lyrics.lines[i].text, timeMs: lyrics.lines[i].timeMs, slot });
    }
    return slice;
  }, [lyrics, activeIndex]);

  // One canvas, one loop: cached layout measurements (zero layout thrashing) + clamped node-to-node threads.
  useEffect(() => {
    if (visibleWindow.length === 0) return;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let stageW = stage.clientWidth || 800;
    let stageH = stage.clientHeight || 420;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const measureWrappers = () => {
      for (const item of visibleWindow) {
        const w = wrapperRefs.current.get(item.index);
        if (w) widthMapRef.current.set(item.index, w.offsetWidth);
      }
    };

    const resize = () => {
      stageW = stage.clientWidth || 800;
      stageH = stage.clientHeight || 420;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(stageW * dpr);
      canvas.height = Math.round(stageH * dpr);
      measureWrappers();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    const live = new Set(visibleWindow.map((v) => v.index));
    for (const key of posMapRef.current.keys()) {
      if (!live.has(key)) {
        posMapRef.current.delete(key);
        widthMapRef.current.delete(key);
      }
    }

    let rafId = 0;
    let phase = performance.now() * 0.001;
    let clock = 0;
    let lastNow = performance.now();
    let hidden = document.visibilityState === 'hidden';

    const onVisibilityChange = () => {
      hidden = document.visibilityState === 'hidden';
      if (!hidden) {
        lastNow = performance.now();
        if (!rafId) rafId = requestAnimationFrame(animate);
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const animate = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const playing = getPlaybackClockSnapshot().isPlaying;
      const speedScale = reducedMotion ? 0.12 : playing ? 0.8 : 0.3;
      phase += dt * speedScale;
      clock += dt * (reducedMotion ? 0.2 : 1);
      const glideDamp = reducedMotion ? 1 : 1 - Math.exp(-2.8 * dt);

      // Measure any newly mounted wrapper BEFORE writing transforms (avoids layout thrashing)
      for (const item of visibleWindow) {
        if (!widthMapRef.current.has(item.index)) {
          const w = wrapperRefs.current.get(item.index);
          if (w && w.offsetWidth > 0) widthMapRef.current.set(item.index, w.offsetWidth);
        }
      }

      type Node = { x: number; y: number; curve: number; index: number };
      const nodes: Node[] = [];

      for (const item of visibleWindow) {
        const wrapper = wrapperRefs.current.get(item.index);
        const s = item.slot;
        const isActive = item.index === activeIndex;
        const seed = item.index * 1.6180339;
        const kind = item.index % 4;
        const speedMult = 0.72 + ((item.index * 37) % 10) * 0.055;
        const t = phase * speedMult + seed;
        const amp = isActive ? 0.45 : 0.9;

        let dx = 0, dy = 0;
        if (kind === 0) { const w = Math.sin(t * 0.48); dx = w * 12 * amp; dy = w * 7 * amp + Math.cos(t * 0.31) * 3 * amp; }
        else if (kind === 1) { dx = Math.sin(t * 0.42) * 14 * amp; dy = -Math.abs(Math.cos(t * 0.42)) * 8 * amp + 4 * amp; }
        else if (kind === 2) { dx = Math.cos(t * 0.29) * 10 * amp; dy = Math.sin(t * 0.64) * s.sway * 1.2 * amp; }
        else { dx = Math.sin(t * 0.38) * 13 * amp; dy = Math.sin(t * 0.76 + 0.8) * 7 * amp; }

        const cachedW = widthMapRef.current.get(item.index) ?? (isActive ? 360 : 220);
        const padX = Math.min(stageW * 0.45, cachedW * 0.5 + 20);
        const padY = isActive ? 42 : 24;
        const rawTx = (s.x / 100) * stageW + dx;
        const rawTy = (s.y / 100) * stageH + dy;
        const tx = Math.min(Math.max(rawTx, padX), Math.max(padX, stageW - padX));
        const ty = Math.min(Math.max(rawTy, padY), Math.max(padY, stageH - padY));

        let cur = posMapRef.current.get(item.index);
        if (!cur) {
          const a = (item.index * 2.39996) % (Math.PI * 2);
          cur = {
            x: Math.min(Math.max(tx + Math.cos(a) * 56, padX), Math.max(padX, stageW - padX)),
            y: Math.min(Math.max(ty + Math.sin(a) * 34, padY), Math.max(padY, stageH - padY)),
          };
          posMapRef.current.set(item.index, cur);
        } else {
          cur.x += (tx - cur.x) * glideDamp;
          cur.y += (ty - cur.y) * glideDamp;
        }

        if (wrapper) {
          wrapper.style.transform = `translate3d(calc(-50% + ${cur.x.toFixed(1)}px), calc(-50% + ${cur.y.toFixed(1)}px), 0)`;
        }
        const nodeX = cur.x - cachedW / 2 + (isActive ? 14 : 8);
        nodes.push({ x: nodeX, y: cur.y, curve: s.curve, index: item.index });
      }

      // Progress ring on the active node
      if (ringRef.current && lyrics) {
        const a = lyrics.lines[activeIndex]?.timeMs;
        const b = lyrics.lines[activeIndex + 1]?.timeMs;
        let p = 0;
        if (lyrics.isSynced && a != null && b != null && b > a) {
          p = Math.min(1, Math.max(0, (getLiveProgressMs() + 250 - a) / (b - a)));
        }
        ringRef.current.style.strokeDashoffset = String(RING_C * (1 - p));
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, stageW, stageH);
      ctx.globalCompositeOperation = 'lighter';

      if (withBackdrop && backdrop.length > 0) {
        for (const st of backdrop) {
          const tw = 0.6 + 0.4 * Math.sin(st.phase + clock * st.speed);
          const x = st.x * stageW;
          const y = st.y * stageH;
          const rr = st.r * (0.9 + 0.2 * tw);
          const col = st.warm ? '255,236,214' : '255,196,208';
          ctx.fillStyle = `rgba(${col},${(0.35 + 0.5 * tw).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
        }
      }

      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const touches = a.index === activeIndex || b.index === activeIndex;
        const cx = (a.x + b.x) * 0.5;
        const cy = (a.y + b.y) * 0.5 + a.curve;

        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        const base = touches ? 0.42 : 0.16;
        grad.addColorStop(0, `rgba(255,170,185,${(base * 0.25).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(255,190,200,${base.toFixed(3)})`);
        grad.addColorStop(1, `rgba(228,140,185,${(base * 0.25).toFixed(3)})`);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        if (!touches) ctx.setLineDash([2, 7]);
        ctx.strokeStyle = grad;
        ctx.lineWidth = touches ? 1.2 : 0.8;
        ctx.stroke();
        ctx.restore();

        // Slow light travelling along the thread
        const u = (phase * 0.16 + i * 0.27) % 1;
        const inv = 1 - u;
        const sx = inv * inv * a.x + 2 * inv * u * cx + u * u * b.x;
        const sy = inv * inv * a.y + 2 * inv * u * cy + u * u * b.y;
        const al = Math.sin(u * Math.PI) * (touches ? 0.9 : 0.4);
        const rad = touches ? 8 : 4.5;
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
        g.addColorStop(0, `rgba(255,240,242,${al.toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,160,180,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();
      }

      rafId = requestAnimationFrame(animate);
    };
    if (!hidden) rafId = requestAnimationFrame(animate);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [visibleWindow, activeIndex, reducedMotion, lyrics, withBackdrop, backdrop]);

  const handleLineClick = (timeMs: number | null) => {
    if (timeMs === null) return;
    if (isDemoMode) {
      demoControl('seek', timeMs);
    } else if (api && track) {
      syncPlaybackClock({
        progressMs: timeMs,
        durationMs: track.durationMs,
        isPlaying: getPlaybackClockSnapshot().isPlaying,
        trackId: track.id,
        forceSnap: true,
      });
      void api.spotify.controlPlayback('seek', timeMs);
    }
  };

  if (!track || isLoading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <div className="relative grid h-14 w-14 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full border border-rose-300/20" />
          <Star className="h-6 w-6 text-rose-200/70" />
        </div>
        <p className="text-xs tracking-[0.3em] text-rose-200/60">{isLoading ? 'Aligning the stars' : 'Waiting for music'}</p>
      </div>
    );
  }

  if (!lyrics || lyrics.lines.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <Sparkles className="mb-4 h-8 w-8 text-rose-300/50" />
        <p className="font-display text-2xl text-white/85">{track.title}</p>
        <p className="mt-2 max-w-xs text-sm text-rose-200/55">No lyrics for this one. Let the stars carry it.</p>
      </div>
    );
  }

  return (
    <div ref={stageRef} className="relative h-full min-h-[260px] w-full select-none overflow-hidden">
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />

      <AnimatePresence mode="popLayout" initial={false}>
        {visibleWindow.map((item) => {
          const distance = Math.abs(item.index - activeIndex);
          const isActive = item.index === activeIndex;
          const opacity = isActive ? 1 : distance === 1 ? 0.78 : 0.44;
          const scale = isActive ? 1 : distance === 1 ? 0.93 : 0.86;
          const words = item.text ? item.text.split(' ') : ['···'];
          const seekable = item.timeMs !== null;

          return (
            <div key={`${lyrics.trackId}-${item.index}`} className="absolute left-0 top-0">
              {/* AnimatePresence (popLayout) owns the ref of its direct child, so ours lives one level down. */}
              <div
                ref={(el) => {
                  if (el) wrapperRefs.current.set(item.index, el);
                  else wrapperRefs.current.delete(item.index);
                }}
                className="will-change-transform"
              >
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity, scale }}
                  exit={{ opacity: 0, scale: 0.86 }}
                  transition={{ duration: 0.55, ease: EASE }}
                  onClick={() => handleLineClick(item.timeMs)}
                  aria-label={`${item.text}${seekable ? ' (jump to this line)' : ''}`}
                  className={`group flex appearance-none items-center gap-4 rounded-full border-0 bg-transparent p-0 text-left outline-none focus-visible:ring-1 focus-visible:ring-rose-300/50 ${seekable ? 'cursor-pointer' : 'cursor-default'} ${isActive ? 'max-w-[min(86%,780px)]' : 'max-w-[min(62%,420px)]'}`}
                >
                  <span className="relative flex shrink-0 items-center justify-center">
                    {isActive ? (
                      <>
                        <svg className="absolute -rotate-90" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                          <circle cx="14" cy="14" r={RING_R} fill="none" stroke="rgba(244,114,150,0.18)" strokeWidth="1.2" />
                          <circle ref={ringRef} cx="14" cy="14" r={RING_R} fill="none" stroke="rgba(255,226,232,0.9)" strokeWidth="1.4" strokeLinecap="round" strokeDasharray={RING_C} strokeDashoffset={RING_C} />
                        </svg>
                        <span className="relative h-3 w-3 rounded-full bg-white shadow-[0_0_22px_rgba(244,114,150,1),0_0_46px_rgba(251,113,133,0.7)]" />
                        <span className="absolute h-8 w-8 animate-pulse rounded-full bg-rose-300/10" style={{ animationDuration: '4.5s' }} />
                      </>
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-rose-200/60 shadow-[0_0_10px_rgba(244,114,150,0.5)] transition-colors duration-500 group-hover:bg-white" />
                    )}
                  </span>

                  {isActive ? (
                    <span
                      key={`active-${item.index}`}
                      className="font-display text-balance text-xl font-medium leading-[1.18] tracking-[0.01em] sm:text-3xl xl:text-[34px] [text-shadow:0_0_20px_rgba(244,114,150,0.4)]"
                    >
                      {words.map((w, wi) => (
                        <motion.span
                          key={wi}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.45, delay: Math.min(0.35, 0.045 * wi), ease: EASE }}
                          className="mr-[0.28em] inline-block py-[0.06em] bg-gradient-to-b from-white via-white to-rose-200 bg-clip-text text-transparent"
                        >
                          {w}
                        </motion.span>
                      ))}
                    </span>
                  ) : (
                    <span className="font-display truncate text-xs font-normal leading-snug tracking-wide text-rose-100/90 [text-shadow:0_0_14px_rgba(3,6,22,0.95),0_0_3px_rgba(3,6,22,0.9)] transition-colors duration-500 group-hover:text-white sm:text-sm">
                      {item.text || '···'}
                    </span>
                  )}
                </motion.button>
              </div>
            </div>
          );
        })}
      </AnimatePresence>
    </div>
  );
});
