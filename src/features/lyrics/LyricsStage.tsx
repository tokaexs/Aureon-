import { memo, useEffect, useRef, useState } from 'react';
import { MicVocal, Sparkles } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';

interface LyricsStageProps {
  compact?: boolean;
  align?: 'center' | 'left';
  hideHeader?: boolean;
}

export const LyricsStage = memo(function LyricsStage({
  compact = false,
  align = 'center',
  hideHeader = false,
}: LyricsStageProps) {
  const { lyrics, isLoading, track, activeIndex, seekToLine } = useSyncedLyricIndex();
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number>(0);
  const resumeTimerRef = useRef<number | null>(null);
  const lastTrackIdRef = useRef<string | undefined>(undefined);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [showResumeSync, setShowResumeSync] = useState(false);
  // Buttery 60fps damped scroll to keep active lyric centered
  useEffect(() => {
    const container = containerRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl || autoScrollPaused) return;

    const cRect = container.getBoundingClientRect();
    const aRect = activeEl.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      (aRect.top - cRect.top) -
      container.clientHeight / 2 +
      aRect.height / 2;

    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
    const isInitialForTrack = lastTrackIdRef.current !== lyrics?.trackId;
    lastTrackIdRef.current = lyrics?.trackId;
    if (isInitialForTrack || reducedMotion || Math.abs(targetTop - container.scrollTop) < 0.5) {
      container.scrollTop = targetTop;
      scrollRafRef.current = 0;
      return;
    }

    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const diff = targetTop - container.scrollTop;
      if (Math.abs(diff) < 0.5) {
        container.scrollTop = targetTop;
        scrollRafRef.current = 0;
        return;
      }
      container.scrollTop += diff * (1 - Math.exp(-10 * dt));
      scrollRafRef.current = requestAnimationFrame(step);
    };

    scrollRafRef.current = requestAnimationFrame(step);
    return () => {
      if (scrollRafRef.current) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = 0;
      }
    };
  }, [activeIndex, lyrics?.trackId, autoScrollPaused, reducedMotion]);

  useEffect(() => () => {
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
  }, []);

  const pauseAutoScroll = () => {
    if (scrollRafRef.current) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = 0;
    }
    const container = containerRef.current;
    const activeEl = activeLineRef.current;
    if (container && activeEl) {
      const containerRect = container.getBoundingClientRect();
      const activeRect = activeEl.getBoundingClientRect();
      const targetTop = container.scrollTop + activeRect.top - containerRect.top -
        container.clientHeight / 2 + activeRect.height / 2;
      setShowResumeSync(Math.abs(targetTop - container.scrollTop) > 18);
    }
    setAutoScrollPaused(true);
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      resumeTimerRef.current = null;
      setAutoScrollPaused(false);
      setShowResumeSync(false);
    }, 4000);
  };

  const resumeAutoScroll = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setAutoScrollPaused(false);
    setShowResumeSync(false);
  };

  const handleLineClick = (timeMs: number | null) => {
    resumeAutoScroll();
    seekToLine(timeMs);
  };

  if (!track) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-6">
        <MicVocal className="h-10 w-10 text-white/25 mb-3" />
        <p className="text-sm text-white/60">Play a track to experience CLEFLYRIC Lyrics.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3">
        <div className="h-7 w-7 rounded-full border-2 border-violet-electric/40 border-t-violet-glow animate-spin" />
        <p className="text-xs tracking-widest uppercase text-white/50">Loading Lyrics...</p>
      </div>
    );
  }

  if (!lyrics || lyrics.lines.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-6 max-w-md mx-auto">
        <div className="mb-4 rounded-2xl glass-pill p-4">
          <MicVocal className="h-7 w-7 text-violet-glow/80" />
        </div>
        <h3 className="font-display text-lg font-semibold text-white mb-2">
          Lyrics Unavailable
        </h3>
        <p className="text-sm text-white/60 leading-relaxed mb-5">
          {lyrics?.notice ||
            'No licensed lyrics are currently available for this track.'}
        </p>
        <GlassButton
          size="md"
          material="tinted"
          className="bg-violet-600 text-white"
          onClick={() => setRoute('settings')}
        >
          Configure Lyrics Provider
        </GlassButton>
      </div>
    );
  }

  const isLeft = align === 'left';

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full overflow-hidden">
      {/* Header Badge */}
      {!hideHeader && (
        <div className={`mb-2 flex items-center justify-between gap-2 ${isLeft ? '' : 'justify-center'}`}>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/80">
            <Sparkles className="h-3 w-3 text-violet-glow" />
            Lyrics {lyrics.isSynced ? '• Synced' : '• Plain'}
          </span>
          <span className="text-[11px] font-mono text-white/40 truncate">
            {lyrics.providerName}
          </span>
        </div>
      )}

      {/* Typography Stream with Top/Bottom Fade & Centered Padding */}
      <div
        ref={containerRef}
        onWheel={pauseAutoScroll}
        onTouchStart={pauseAutoScroll}
        className={`relative flex-1 min-h-0 w-full overflow-y-auto no-scrollbar lyrics-mask py-24 space-y-5 ${
          isLeft ? 'text-left pl-5 pr-2' : 'text-center px-3 mx-auto max-w-3xl'
        }`}
      >
        {autoScrollPaused && showResumeSync && (
          <button
            type="button"
            onClick={resumeAutoScroll}
            className="sticky top-2 z-10 mx-auto mb-2 block rounded-full border border-white/15 bg-black/75 px-3 py-1.5 text-[11px] font-medium text-white/80 shadow-lg backdrop-blur-md transition-colors hover:bg-black/90 hover:text-white"
          >
            Resume lyric sync
          </button>
        )}
        {lyrics.lines.map((line, i) => {
          const isCurrent = lyrics.isSynced && i === activeIndex;
          const isPast = lyrics.isSynced && i < activeIndex;
          const distance = activeIndex >= 0 ? Math.abs(i - activeIndex) : 0;
          const lineOpacity = !lyrics.isSynced
            ? 0.88
            : isCurrent
              ? 1
              : isPast
                ? 0.3
                : Math.max(0.32, 0.7 - distance * 0.14);

          return (
            <div
              key={`${i}-${line.text.slice(0, 12)}`}
              ref={isCurrent ? activeLineRef : null}
              onClick={() => handleLineClick(line.timeMs)}
              style={{
                opacity: lineOpacity,
                transform: isCurrent ? 'scale(1.02) translateZ(0)' : 'scale(0.985) translateZ(0)',
                willChange: distance <= 4 ? 'opacity, transform' : 'auto',
              }}
              className={`relative max-w-full break-words [overflow-wrap:anywhere] font-sans leading-snug select-text transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isLeft ? 'origin-left' : 'origin-center'
              } ${line.timeMs !== null ? 'cursor-pointer hover:opacity-95' : ''}`}
            >
              {isCurrent && isLeft && (
                <span
                  aria-hidden="true"
                  className="absolute -left-4 top-1 bottom-1 w-[2.5px] rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]"
                />
              )}
              <p
                className={
                  compact
                    ? isCurrent
                      ? 'text-lg sm:text-xl font-bold text-white'
                      : 'text-sm sm:text-base font-medium text-white/60'
                    : isCurrent
                      ? 'text-xl sm:text-2xl font-bold text-white [text-shadow:0_2px_18px_rgba(255,255,255,0.28)]'
                      : 'text-base sm:text-lg font-medium text-white/60'
                }
              >
                {line.text}
              </p>
            </div>
          );
        })}
      </div>

      {lyrics.notice && (
        <p className="mt-2 text-[11px] text-white/40 truncate">{lyrics.notice}</p>
      )}
    </div>
  );
});
