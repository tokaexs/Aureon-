import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getElectronAPI } from '@/services/electronBridge';
import { DEMO_RECENTLY_PLAYED } from '@/services/mockSpotify';
import { useSonoraStore } from '@/store/useSonoraStore';

export function useSpotifySync() {
  const api = getElectronAPI();
  const queryClient = useQueryClient();
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const setConnectionStatus = useSonoraStore((s) => s.setConnectionStatus);
  const setPlayback = useSonoraStore((s) => s.setPlayback);
  const tickDemoProgress = useSonoraStore((s) => s.tickDemoProgress);
  const playback = useSonoraStore((s) => s.playback);
  const route = useSonoraStore((s) => s.route);
  const setRoute = useSonoraStore((s) => s.setRoute);

  const statusQuery = useQuery({
    queryKey: ['spotify-status'],
    queryFn: async () => {
      if (!api) return connectionStatus;
      return api.spotify.getStatus();
    },
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });

  useEffect(() => {
    if (statusQuery.data) {
      setConnectionStatus(statusQuery.data);
      if (statusQuery.data.connected && route === 'welcome') {
        setRoute('now-playing');
      }
    }
  }, [statusQuery.data, setConnectionStatus, route, setRoute]);

  const playbackQuery = useQuery({
    queryKey: ['spotify-playback'],
    queryFn: async () => {
      if (!api) throw new Error('Electron bridge unavailable');
      return api.spotify.getCurrentPlayback();
    },
    enabled: Boolean(api && connectionStatus.connected && !isDemoMode),
    refetchInterval: 3000,
    retry: 1,
  });

  useEffect(() => {
    if (playbackQuery.data && !isDemoMode) {
      setPlayback(playbackQuery.data);
    }
  }, [playbackQuery.data, isDemoMode, setPlayback]);

  // Drift-free local progress interpolation (avoids 3s poll snap-backs)
  const [interpolatedMs, setInterpolatedMs] = useState(0);
  const interpolatedRef = useRef(0);
  const lastTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    const trackId = playback.track?.id ?? null;
    const drift = Math.abs(interpolatedRef.current - playback.progressMs);

    // Only snap on track change, pause, or real seek (> 1.4s drift)
    if (trackId !== lastTrackIdRef.current || !playback.isPlaying || drift > 1400) {
      lastTrackIdRef.current = trackId;
      interpolatedRef.current = playback.progressMs;
      setInterpolatedMs(playback.progressMs);
    }
  }, [playback.progressMs, playback.track?.id, playback.isPlaying]);

  useEffect(() => {
    let lastTick = performance.now();
    const interval = setInterval(() => {
      const now = performance.now();
      const dt = now - lastTick;
      lastTick = now;

      if (isDemoMode) {
        tickDemoProgress(dt);
        return;
      }
      if (playback.isPlaying && playback.track) {
        const next = Math.min(playback.track.durationMs, interpolatedRef.current + dt);
        interpolatedRef.current = next;
        setInterpolatedMs(next);
      }
    }, 100);
    return () => clearInterval(interval);
  }, [isDemoMode, playback.isPlaying, playback.track, tickDemoProgress]);

  const recentlyPlayedQuery = useQuery({
    queryKey: ['spotify-recently-played', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || !api || !connectionStatus.connected) {
        return DEMO_RECENTLY_PLAYED;
      }
      return api.spotify.getRecentlyPlayed(24);
    },
    staleTime: 30_000,
  });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['spotify-status'] });
    void queryClient.invalidateQueries({ queryKey: ['spotify-playback'] });
    void queryClient.invalidateQueries({ queryKey: ['spotify-recently-played'] });
  };

  return {
    interpolatedMs: isDemoMode ? playback.progressMs : interpolatedMs,
    isLoadingPlayback: playbackQuery.isLoading,
    playbackError: playbackQuery.error instanceof Error ? playbackQuery.error.message : null,
    recentlyPlayed: recentlyPlayedQuery.data ?? [],
    isLoadingRecent: recentlyPlayedQuery.isLoading,
    refreshAll,
  };
}
