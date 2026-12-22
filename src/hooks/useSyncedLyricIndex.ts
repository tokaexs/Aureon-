import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import {
  buildLineTimings,
  findLyricPosition,
  LYRIC_LOOKAHEAD_MS,
  normalizeLyricLines,
} from '@/utils/lyricTimeline';
import {
  getCurrentProgressMs,
  getPlaybackClockSnapshot,
  subscribePlaybackClock,
  syncPlaybackClock,
} from '@/utils/playbackClock';

export function useSyncedLyricIndex() {
  const { data: lyrics, isLoading } = useLyricsQuery();
  const track = useCleflyricStore((s) => s.playback.track);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const lyricOffsetMs = useCleflyricStore((s) => s.lyricOffsetMs);
  const api = getElectronAPI();
  const [activeIndex, setActiveIndex] = useState(0);
  const lineProgressRef = useRef(0);
  const timeToNextMsRef = useRef(Number.POSITIVE_INFINITY);
  const isInstrumentalGapRef = useRef(false);

  const normalizedLines = useMemo(
    () => normalizeLyricLines(lyrics?.lines ?? []),
    [lyrics?.lines]
  );
  const stageLines = useMemo(
    () => lyrics?.isSynced ? normalizedLines.filter((line) => line.timeMs !== null) : normalizedLines,
    [lyrics?.isSynced, normalizedLines]
  );
  const stageLyrics = useMemo(
    () => lyrics ? { ...lyrics, lines: stageLines } : lyrics,
    [lyrics, stageLines]
  );
  const timedLines = useMemo(
    () => buildLineTimings(stageLines, Boolean(lyrics?.isSynced), track?.durationMs ?? 0),
    [stageLines, lyrics?.isSynced, track?.durationMs]
  );

  useEffect(() => {
    const compute = () => {
      const position = findLyricPosition(
        timedLines,
        getCurrentProgressMs() + lyricOffsetMs,
        Boolean(lyrics?.isSynced),
        LYRIC_LOOKAHEAD_MS
      );
      lineProgressRef.current = position.lineProgress;
      timeToNextMsRef.current = position.timeToNextMs;
      isInstrumentalGapRef.current = position.isInstrumentalGap;
      setActiveIndex((previous) => previous === position.activeIndex ? previous : position.activeIndex);
    };

    const unsubscribe = subscribePlaybackClock(compute);
    return unsubscribe;
  }, [timedLines, lyrics?.isSynced, lyricOffsetMs]);

  const seekToLine = useCallback(
    (timeMs: number | null) => {
      if (timeMs === null || !api || !track) return;
      const clamped = Math.max(0, Math.min(track.durationMs, timeMs - lyricOffsetMs));
      syncPlaybackClock({
        progressMs: clamped,
        durationMs: track.durationMs,
        isPlaying: getPlaybackClockSnapshot().isPlaying,
        trackId: track.id,
        forceSnap: true,
      });
      const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
      void providerApi.controlPlayback('seek', clamped);
      window.dispatchEvent(new CustomEvent('cleflyric:refresh-playback', { detail: { delayMs: 700 } }));
    },
    [api, activeProvider, lyricOffsetMs, track]
  );

  return {
    lyrics: stageLyrics,
    isLoading,
    track,
    activeIndex,
    lineProgressRef,
    timeToNextMsRef,
    isInstrumentalGapRef,
    seekToLine,
  };
}
