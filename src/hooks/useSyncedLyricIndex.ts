import { useEffect, useState } from 'react';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import {
  getLiveProgressMs,
  getPlaybackClockSnapshot,
  subscribePlaybackClock,
  syncPlaybackClock,
} from '@/utils/playbackClock';

export function useSyncedLyricIndex() {
  const { data: lyrics, isLoading } = useLyricsQuery();
  const track = useSonoraStore((s) => s.playback.track);
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const lyricOffsetMs = useSonoraStore((s) => s.lyricOffsetMs);
  const api = getElectronAPI();
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!lyrics || lyrics.lines.length === 0 || !lyrics.isSynced) {
      setActiveIndex(0);
      return;
    }

    const computeIndex = () => {
      const effectiveMs = getLiveProgressMs() + 250 + lyricOffsetMs;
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
  }, [lyrics, lyricOffsetMs]);

  const seekToLine = (timeMs: number | null) => {
    if (timeMs === null || !api || !track) return;
    syncPlaybackClock({
      progressMs: timeMs,
      durationMs: track.durationMs,
      isPlaying: getPlaybackClockSnapshot().isPlaying,
      trackId: track.id,
      forceSnap: true,
    });
    const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
    void providerApi.controlPlayback('seek', timeMs);
  };

  return {
    lyrics,
    isLoading,
    track,
    activeIndex,
    seekToLine,
  };
}
