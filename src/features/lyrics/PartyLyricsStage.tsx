import { memo, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Radio } from 'lucide-react';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useSonoraStore } from '@/store/useSonoraStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { getLiveProgressMs, getPlaybackClockSnapshot, subscribePlaybackClock } from '@/utils/playbackClock';
import { getSongThemeProfile } from '@/utils/songThemeProfile';

export const PartyLyricsStage = memo(function PartyLyricsStage() {
  const { lyrics, isLoading, track, activeIndex, seekToLine } = useSyncedLyricIndex();
  const palette = useSonoraStore((s) => s.palette);
  const themePreset = useSonoraStore((s) => s.settings.themePreset);
  const mood = useSonoraStore((s) => s.vibe.mood);
  const vibeEnergy = useSonoraStore((s) => s.vibe.energy);
  const lyricOffsetMs = useSonoraStore((s) => s.lyricOffsetMs);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);

  const profile = useMemo(() => getSongThemeProfile(track?.id, vibeEnergy), [track?.id, vibeEnergy]);

  const [primaryGlow, secondaryGlow] = useMemo<[string, string]>(() => {
    if (themePreset === 'red-black') return ['#ff1e42', '#ff6b35'];
    if (themePreset === 'party-prism') return ['#ec4899', '#38bdf8'];
    if (themePreset === 'auto') {
      if (mood === 'pop-party') {
        return profile.seed % 3 === 0 ? ['#ec4899', '#38bdf8'] : ['#ff1e42', '#ff6b35'];
      }
      if (mood === 'romantic') return ['#e11d48', '#a855f7'];
      if (mood === 'sad') return ['#38bdf8', '#818cf8'];
    }
    return [palette.accent || '#a855f7', palette.primary || '#38bdf8'];
  }, [themePreset, mood, profile.seed, palette.accent, palette.primary]);

  const lines = useMemo(() => lyrics?.lines ?? [], [lyrics?.lines]);
  const activeLine = lines[activeIndex];
  const nextLine = lyrics?.isSynced ? lines[activeIndex + 1] : undefined;

  const words = useMemo(
    () => (activeLine?.text ? activeLine.text.trim().split(/\s+/).filter(Boolean) : []),
    [activeLine?.text]
  );

  const wordThresholds = useMemo(() => {
    if (words.length <= 1) return [0];
    const weights = words.map((w) => Math.max(2, w.length));
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    return weights.map((w) => {
      const start = acc / total;
      acc += w;
      return start;
    });
  }, [words]);

  // Smooth word-by-word progress within the active line
  const [lineProgress, setLineProgress] = useState(1);

  useEffect(() => {
    if (!lyrics?.isSynced || !activeLine || activeLine.timeMs === null || words.length <= 1) {
      setLineProgress(1);
      return;
    }

    const startMs = activeLine.timeMs;
    const rawEnd =
      nextLine?.timeMs && nextLine.timeMs > startMs
        ? nextLine.timeMs
        : track?.durationMs && track.durationMs > startMs
          ? Math.min(startMs + 5000, track.durationMs)
          : startMs + 3400;
    const spanMs = Math.max(600, (rawEnd - startMs) * 0.88);

    const update = () => {
      const nowMs = getLiveProgressMs() + 250 + lyricOffsetMs;
      const p = Math.max(0, Math.min(1, (nowMs - startMs) / spanMs));
      setLineProgress(p);
    };

    update();
    let rafId = 0;
    let last = 0;
    const loop = (t: number) => {
      if (t - last >= 40) {
        last = t;
        update();
      }
      rafId = getPlaybackClockSnapshot().isPlaying ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => {
      update();
      if (rafId) cancelAnimationFrame(rafId);
      if (getPlaybackClockSnapshot().isPlaying) rafId = requestAnimationFrame(loop);
    };
    kick();
    const unsub = subscribePlaybackClock(kick);
    return () => {
      unsub();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [lyrics?.isSynced, activeLine, nextLine?.timeMs, track?.durationMs, words.length, lyricOffsetMs]);

  const [liveAudio, setLiveAudio] = useState(() => audioEngine.isLiveActive());

  useEffect(() => audioEngine.subscribe(() => setLiveAudio(audioEngine.isLiveActive())), []);

  const toggleLiveAudio = async () => {
    if (audioEngine.isLiveActive()) {
      audioEngine.disableLive();
      return;
    }
    const ok = await audioEngine.enableSystemAudio();
    if (!ok) {
      await audioEngine.enableMicrophone();
    }
  };

  if (!track) return null;

  if (isLoading) {
    return (
      <div className="pointer-events-none flex h-full w-full items-end justify-center pb-8">
        <div className="rounded-full border border-white/10 bg-black/45 px-5 py-2 backdrop-blur-md">
          <p className="text-[11px] font-medium uppercase tracking-[0.28em] text-white/55">
            Syncing lyrics...
          </p>
        </div>
      </div>
    );
  }

  if (lines.length === 0 || !activeLine) {
    return null;
  }

  let activeWordIdx = 0;
  if (words.length > 1) {
    for (let i = 0; i < wordThresholds.length; i++) {
      if (lineProgress >= wordThresholds[i]) activeWordIdx = i;
    }
  }

  return (
    <div className="pointer-events-none relative flex h-full w-full flex-col items-center justify-end px-4 pb-6 text-center select-none">
      {/* One-click Real-Time Audio Beat Sync toggle */}
      <button
        type="button"
        onClick={() => void toggleLiveAudio()}
        title={liveAudio ? 'Using live audio FFT beat sync (click to switch to clock sync)' : 'Enable real-time System Audio / Mic beat sync'}
        className={`pointer-events-auto absolute right-5 top-3 z-20 flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-md transition-all ${
          liveAudio
            ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
            : 'border-white/12 bg-black/45 text-white/60 hover:border-white/25 hover:text-white'
        }`}
      >
        <Radio className={`h-3 w-3 ${liveAudio ? 'animate-pulse text-emerald-300' : ''}`} />
        <span>{liveAudio ? 'Live Audio Sync' : 'Sync Live Audio'}</span>
      </button>
      <AnimatePresence mode="wait">
        <motion.div
          key={`${track.id}-${activeIndex}`}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
          transition={{ duration: reducedMotion ? 0.15 : 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-auto relative max-w-[min(90vw,780px)] overflow-hidden rounded-2xl border border-white/12 bg-black/55 px-6 py-4 backdrop-blur-2xl"
          style={{
            boxShadow: `0 18px 50px rgba(0, 0, 0, 0.78), 0 0 36px -10px ${primaryGlow}66, inset 0 1px 0 rgba(255, 255, 255, 0.14)`,
          }}
        >
          {/* Top neon rim accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] opacity-85"
            style={{
              background: `linear-gradient(90deg, transparent 5%, ${primaryGlow} 35%, ${secondaryGlow} 65%, transparent 95%)`,
            }}
          />

          <button
            type="button"
            onClick={() => seekToLine(activeLine.timeMs)}
            className="cursor-pointer border-0 bg-transparent p-0 text-center focus:outline-none"
          >
            <p className="font-display text-xl sm:text-2xl lg:text-[1.85rem] font-bold leading-[1.28] tracking-[-0.015em]">
              {words.map((word, wi) => {
                const isLit = !lyrics?.isSynced || wi <= activeWordIdx;
                const isCurrent = lyrics?.isSynced && wi === activeWordIdx;
                return (
                  <span
                    key={`${wi}-${word}`}
                    className="inline-block transition-all duration-200 ease-out"
                    style={{
                      color: isLit ? '#ffffff' : 'rgba(255, 255, 255, 0.36)',
                      transform: isCurrent && !reducedMotion ? 'translateY(-1.5px) scale(1.03)' : 'none',
                      textShadow: isCurrent
                        ? `0 0 22px ${primaryGlow}, 0 0 8px rgba(255,255,255,0.65)`
                        : isLit
                          ? `0 0 14px ${primaryGlow}55`
                          : 'none',
                    }}
                  >
                    {word}
                    {wi < words.length - 1 ? '\u00A0' : ''}
                  </span>
                );
              })}
            </p>
          </button>

          {nextLine && nextLine.text.trim() && (
            <button
              type="button"
              onClick={() => seekToLine(nextLine.timeMs)}
              className="mt-1.5 block w-full cursor-pointer truncate border-0 bg-transparent text-center text-xs sm:text-sm font-medium tracking-wide text-white/45 transition-colors hover:text-white/80 focus:outline-none"
            >
              {nextLine.text}
            </button>
          )}

          {/* Smooth line progress bar */}
          {lyrics?.isSynced && (
            <div className="mt-3 h-[2px] w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full origin-left rounded-full transition-transform duration-75 ease-linear"
                style={{
                  transform: `scaleX(${lineProgress})`,
                  background: `linear-gradient(90deg, ${primaryGlow}, ${secondaryGlow})`,
                }}
              />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
});
