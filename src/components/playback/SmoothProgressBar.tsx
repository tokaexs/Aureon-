import { memo, useEffect, useRef } from 'react';
import { formatDuration } from '@/utils/format';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  subscribePlaybackClock,
} from '@/utils/playbackClock';

interface SmoothProgressBarProps {
  durationMs: number;
  disabled?: boolean;
  onSeek: (targetMs: number) => void;
  fillGradient: string;
  glowShadow: string;
  showThumb?: boolean;
  compact?: boolean;
}

/**
 * 60/120fps GPU-composited scrubber that animates scaleX and translate3d directly
 * via requestAnimationFrame with zero React re-renders during playback.
 */
export const SmoothProgressBar = memo(function SmoothProgressBar({
  durationMs,
  disabled = false,
  onSeek,
  fillGradient,
  glowShadow,
  showThumb = true,
  compact = false,
}: SmoothProgressBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbWrapRef = useRef<HTMLDivElement | null>(null);
  const currentTimeRef = useRef<HTMLSpanElement | null>(null);
  const draggingRef = useRef(false);
  const dragRatioRef = useRef(0);
  const lastSecRef = useRef(-1);

  const safeDuration = Math.max(1, durationMs || 1);

  const applyVisualRatio = (ratio: number, ms: number) => {
    const clamped = Math.min(1, Math.max(0, ratio));
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${clamped})`;
    }
    if (thumbWrapRef.current) {
      thumbWrapRef.current.style.transform = `translate3d(${clamped * 100}%, 0, 0)`;
    }
    const sec = Math.floor(ms / 1000);
    if (sec !== lastSecRef.current && currentTimeRef.current) {
      lastSecRef.current = sec;
      currentTimeRef.current.textContent = formatDuration(ms);
    }
  };

  useEffect(() => {
    let rafId = 0;

    const paint = () => {
      if (!draggingRef.current) {
        const ms = getLiveProgressMs();
        applyVisualRatio(ms / safeDuration, ms);
      }
      if (getPlaybackClockSnapshot().isPlaying || draggingRef.current) {
        rafId = requestAnimationFrame(paint);
      } else {
        rafId = 0;
      }
    };

    const kick = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(paint);
    };

    kick();
    const unsub = subscribePlaybackClock(kick);
    return () => {
      unsub();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [safeDuration]);

  const ratioFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    const ratio = ratioFromClientX(e.clientX);
    dragRatioRef.current = ratio;
    applyVisualRatio(ratio, ratio * safeDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || disabled) return;
    const ratio = ratioFromClientX(e.clientX);
    dragRatioRef.current = ratio;
    applyVisualRatio(ratio, ratio * safeDuration);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const targetMs = Math.round(dragRatioRef.current * safeDuration);
    onSeek(targetMs);
  };

  return (
    <div className={`flex items-center gap-3 ${compact ? 'mb-3' : 'mb-2.5'}`}>
      <span
        ref={currentTimeRef}
        className="w-10 text-right font-mono text-[11px] text-white/55 tabular-nums select-none"
      >
        {formatDuration(getLiveProgressMs())}
      </span>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Track progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration / 1000)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`group relative flex-1 touch-none py-2 -my-2 ${
          disabled ? 'cursor-default opacity-40' : 'cursor-pointer'
        }`}
      >
        <div
          className={`relative w-full rounded-full bg-white/15 overflow-visible transition-[height] duration-200 ${
            compact ? 'h-1.5 group-hover:h-2' : 'h-1 group-hover:h-1.5'
          }`}
        >
          <div
            ref={fillRef}
            className="h-full w-full origin-left rounded-full will-change-transform"
            style={{
              transform: 'scaleX(0)',
              background: fillGradient,
              boxShadow: glowShadow,
            }}
          />
          {showThumb && (
            <div
              ref={thumbWrapRef}
              className="pointer-events-none absolute inset-y-0 left-0 w-full will-change-transform"
              style={{ transform: 'translate3d(0%, 0, 0)' }}
            >
              <span className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 h-3 w-3 rounded-full bg-white shadow-[0_0_12px_#ffffff] scale-90 group-hover:scale-110 transition-transform duration-150" />
            </div>
          )}
        </div>
      </div>

      <span className="w-10 font-mono text-[11px] text-white/55 tabular-nums select-none">
        {formatDuration(durationMs || 0)}
      </span>
    </div>
  );
});
