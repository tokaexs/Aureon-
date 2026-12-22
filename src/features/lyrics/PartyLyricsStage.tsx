import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Mic, Minus, Plus, RotateCcw } from 'lucide-react';
import { toast } from '@/components/liquid-glass/glass-toast';
import { useSyncedLyricIndex } from '@/hooks/useSyncedLyricIndex';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { audioEngine } from '@/utils/audioAnalyser';
import { getLiveProgressMs, subscribePlaybackClock } from '@/utils/playbackClock';
import { getSongThemeProfile } from '@/utils/songThemeProfile';
import {
  clearTapBeatOverride,
  getSongBpm,
  getTapBeatOverride,
  setLyricEstimatedBpm,
  setTapBeatOverride,
} from '@/utils/starBeat';

export const PartyLyricsStage = memo(function PartyLyricsStage() {
  const { lyrics, isLoading, track, activeIndex, seekToLine } = useSyncedLyricIndex();
  const palette = useCleflyricStore((s) => s.palette);
  const themePreset = useCleflyricStore((s) => s.settings.themePreset);
  const mood = useCleflyricStore((s) => s.vibe.mood);
  const vibeEnergy = useCleflyricStore((s) => s.vibe.energy);
  const lyricOffsetMs = useCleflyricStore((s) => s.lyricOffsetMs);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const partyStageMode = useCleflyricStore((s) => s.partyStageMode);
  const setPartyStageMode = useCleflyricStore((s) => s.setPartyStageMode);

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

  // Smooth word-by-word progress driven via DOM ref (60/120fps); only update React when active word changes
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const [activeWordIdx, setActiveWordIdx] = useState(0);

  useEffect(() => {
    if (!lyrics?.isSynced || !activeLine || activeLine.timeMs === null || words.length <= 1) {
      setActiveWordIdx(Math.max(0, words.length - 1));
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = 'scaleX(1)';
      }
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
      const nowMs = getLiveProgressMs() + lyricOffsetMs;
      const p = Math.max(0, Math.min(1, (nowMs - startMs) / spanMs));
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
      let nextIdx = 0;
      for (let i = 0; i < wordThresholds.length; i++) {
        if (p >= wordThresholds[i]) nextIdx = i;
      }
      setActiveWordIdx((prev) => (prev === nextIdx ? prev : nextIdx));
    };

    update();
    return subscribePlaybackClock(update);
  }, [lyrics?.isSynced, activeLine, nextLine?.timeMs, track?.durationMs, words.length, wordThresholds, lyricOffsetMs]);

  const [liveAudio, setLiveAudio] = useState(() => audioEngine.isLiveActive());
  const tapTimesRef = useRef<number[]>([]);
  const [tapBpm, setTapBpm] = useState<number | null>(
    () => getTapBeatOverride(track?.id)?.bpm ?? null
  );

  useEffect(() => audioEngine.subscribe(() => setLiveAudio(audioEngine.isLiveActive())), []);

  useEffect(() => {
    tapTimesRef.current = [];
    setTapBpm(getTapBeatOverride(track?.id)?.bpm ?? null);
  }, [track?.id]);

  // Estimate song BPM from synced lyric phrase cadence when available
  useEffect(() => {
    if (!track?.id || !lyrics?.isSynced || lyrics.lines.length < 6) return;
    const gaps: number[] = [];
    for (let i = 1; i < Math.min(lyrics.lines.length, 32); i++) {
      const prev = lyrics.lines[i - 1]?.timeMs;
      const cur = lyrics.lines[i]?.timeMs;
      if (prev != null && cur != null && cur > prev) {
        const g = cur - prev;
        if (g >= 700 && g <= 6500) gaps.push(g);
      }
    }
    if (gaps.length < 4) return;
    gaps.sort((a, b) => a - b);
    const medianGap = gaps[Math.floor(gaps.length / 2)];
    // Map median lyric phrase gap to a natural musical BPM (72..148)
    let bpm = (60_000 * 4) / medianGap;
    while (bpm > 148) bpm *= 0.5;
    while (bpm < 72) bpm *= 2;
    setLyricEstimatedBpm(track.id, bpm);
  }, [track?.id, lyrics]);

  const handleTapTempo = () => {
    if (!track?.id) return;
    const now = performance.now();
    const prev = tapTimesRef.current;
    const recent =
      prev.length > 0 && now - prev[prev.length - 1] <= 2200 ? prev.slice(-5) : [];
    const next = [...recent, now];
    tapTimesRef.current = next;

    const liveMs = getLiveProgressMs();
    if (next.length >= 2) {
      let sum = 0;
      for (let i = 1; i < next.length; i++) {
        sum += next[i] - next[i - 1];
      }
      const avgMs = sum / (next.length - 1);
      const bpm = Math.round(Math.min(185, Math.max(55, 60_000 / avgMs)));
      setTapBeatOverride(track.id, bpm, liveMs);
      setTapBpm(bpm);
    } else if (tapBpm) {
      setTapBeatOverride(track.id, tapBpm, liveMs);
    }
  };

  const handleResetTap = () => {
    tapTimesRef.current = [];
    clearTapBeatOverride(track?.id);
    setTapBpm(null);
  };

  const handleAdjustBpm = (delta: number) => {
    if (!track?.id) return;
    const baseBpm = tapBpm ?? getSongBpm(vibeEnergy, track.id);
    const nextBpm = Math.round(Math.min(185, Math.max(55, baseBpm + delta)));
    const anchor = getTapBeatOverride(track.id)?.phaseAnchorMs ?? getLiveProgressMs();
    setTapBeatOverride(track.id, nextBpm, anchor);
    setTapBpm(nextBpm);
  };

  const toggleMicAudio = async () => {
    if (audioEngine.isLiveActive()) {
      audioEngine.disableLive();
      setLiveAudio(false);
      return;
    }
    const ok = await audioEngine.enableMicrophone();
    setLiveAudio(audioEngine.isLiveActive());
    if (!ok) {
      toast.error('Microphone access denied', {
        description: 'Allow Microphone permission for CLEFLYRIC in macOS System Settings → Privacy & Security.',
      });
    }
  };

  if (!track) return null;

  if (isLoading) {
    return (
      <div className="pointer-events-none relative flex h-full w-full items-end justify-center pb-8">
        <div className="rounded-full border border-white/10 bg-black/45 px-5 py-2 backdrop-blur-md">
          <p className="text-[11px] font-medium uppercase tracking-[0.28em] text-white/55">
            Syncing lyrics...
          </p>
        </div>
      </div>
    );
  }

  const hasVisibleLyrics = lines.length > 0 && Boolean(activeLine);

  return (
    <div className="pointer-events-none relative flex h-full w-full flex-col items-center justify-end px-4 pb-6 text-center select-none">
      {/* Stage/Tunnel toggle + Tap Tempo + Mic Beat Sync controls */}
      <div className="pointer-events-auto absolute right-5 top-3 z-20 flex items-center gap-2">
        <div className="flex items-center overflow-hidden rounded-full border border-white/12 bg-black/50 p-0.5 backdrop-blur-md">
          {(['tunnel', 'stage', 'gold'] as const).map((m) => {
            const active = partyStageMode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setPartyStageMode(m)}
                className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider transition-[background-color,color,box-shadow] duration-150 ${
                  active
                    ? m === 'gold'
                      ? 'bg-gradient-to-r from-cyan-400 via-violet-500 to-rose-500 text-white shadow-[0_0_12px_rgba(34,211,238,0.5)]'
                      : 'bg-gradient-to-r from-cyan-500 to-rose-500 text-white shadow-[0_0_12px_rgba(244,63,94,0.45)]'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                {m === 'tunnel' ? 'Tunnel' : m === 'stage' ? 'Stage' : 'Prism'}
              </button>
            );
          })}
        </div>
        <div className="flex items-center overflow-hidden rounded-full border border-white/12 bg-black/50 backdrop-blur-md">
          <button
            type="button"
            onClick={() => handleAdjustBpm(-2)}
            title="Decrease BPM (-2)"
            className="cursor-pointer border-r border-white/10 px-2 py-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white active:scale-95"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleTapTempo}
            title="Tap 2+ times on the beat to lock Party Mode to the exact tempo and phase"
            className={`flex cursor-pointer items-center gap-1.5 px-3 py-1 text-[11px] font-medium transition-[color,transform] duration-150 active:scale-95 ${
              tapBpm ? 'text-white' : 'text-white/70 hover:text-white'
            }`}
          >
            <Activity
              className="h-3 w-3"
              style={tapBpm ? { color: primaryGlow } : undefined}
            />
            <span>{tapBpm ? `${tapBpm} BPM` : 'Tap Beat'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleAdjustBpm(2)}
            title="Increase BPM (+2)"
            className="cursor-pointer border-l border-white/10 px-2 py-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white active:scale-95"
          >
            <Plus className="h-3 w-3" />
          </button>
          {tapBpm && (
            <button
              type="button"
              onClick={handleResetTap}
              title="Reset tap tempo to automatic lyric/vibe BPM"
              className="cursor-pointer border-l border-white/10 px-2 py-1 text-white/45 transition-colors hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => void toggleMicAudio()}
          title={liveAudio ? 'Using live audio FFT beat sync (click to disable)' : 'Use microphone for live speaker beat sync'}
          className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold backdrop-blur-md transition-[background-color,border-color,color,box-shadow] duration-150 ${
            liveAudio
              ? 'border-green-400/80 bg-green-500/35 text-green-100 shadow-[0_0_20px_rgba(34,197,94,0.6)]'
              : 'border-white/12 bg-black/50 text-white/65 hover:border-white/25 hover:text-white'
          }`}
        >
          <Mic className={`h-3 w-3 ${liveAudio ? 'animate-pulse text-green-300' : ''}`} />
          <span>{liveAudio ? 'Mic On' : 'Mic'}</span>
        </button>
      </div>

      {hasVisibleLyrics && activeLine && (
        <motion.div
          key={`${track.id}-${activeIndex}`}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0.1 : 0.16, ease: [0.22, 1, 0.36, 1] }}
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
            <p className="max-w-full break-words [overflow-wrap:anywhere] font-display text-xl sm:text-2xl lg:text-[1.85rem] font-bold leading-[1.28] tracking-[-0.015em]">
              {words.map((word, wi) => {
                const isLit = !lyrics?.isSynced || wi <= activeWordIdx;
                const isCurrent = lyrics?.isSynced && wi === activeWordIdx;
                return (
                  <span
                    key={`${wi}-${word}`}
                    className="inline-block transition-colors duration-150 ease-out"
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
                ref={progressFillRef}
                className="h-full origin-left rounded-full will-change-transform"
                style={{
                  transform: 'scaleX(0)',
                  background: `linear-gradient(90deg, ${primaryGlow}, ${secondaryGlow})`,
                }}
              />
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
});
