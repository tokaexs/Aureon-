import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getElectronAPI } from '@/services/electronBridge';
import { DEMO_RECENTLY_PLAYED } from '@/services/mockSpotify';
import { useSonoraStore } from '@/store/useSonoraStore';
import { syncPlaybackClock } from '@/utils/playbackClock';

export function useSpotifySync() {
  const api = getElectronAPI();
  const queryClient = useQueryClient();
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const setActiveProvider = useSonoraStore((s) => s.setActiveProvider);
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const setConnectionStatus = useSonoraStore((s) => s.setConnectionStatus);
  const ytMusicStatus = useSonoraStore((s) => s.ytMusicStatus);
  const setYtMusicStatus = useSonoraStore((s) => s.setYtMusicStatus);
  const setPlayback = useSonoraStore((s) => s.setPlayback);
  const demoControl = useSonoraStore((s) => s.demoControl);
  const playback = useSonoraStore((s) => s.playback);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const hasAutoRedirectedRef = useRef(false);

  const statusQuery = useQuery({
    queryKey: ['spotify-status'],
    queryFn: async () => {
      if (!api) return useSonoraStore.getState().connectionStatus;
      return api.spotify.getStatus();
    },
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });

  useEffect(() => {
    if (statusQuery.data) {
      setConnectionStatus(statusQuery.data);
      if (
        statusQuery.data.connected &&
        !hasAutoRedirectedRef.current &&
        useSonoraStore.getState().route === 'welcome'
      ) {
        hasAutoRedirectedRef.current = true;
        setRoute('now-playing');
      }
    }
  }, [statusQuery.data, setConnectionStatus, setRoute]);

  const ytStatusQuery = useQuery({
    queryKey: ['ytmusic-status'],
    queryFn: async () => {
      if (!api) return useSonoraStore.getState().ytMusicStatus;
      return api.ytmusic.getStatus();
    },
    refetchOnWindowFocus: true,
    refetchInterval: 4000,
    staleTime: 2000,
  });

  useEffect(() => {
    if (ytStatusQuery.data) {
      setYtMusicStatus(ytStatusQuery.data);
      if (
        ytStatusQuery.data.connected &&
        !useSonoraStore.getState().connectionStatus.connected
      ) {
        setActiveProvider('ytmusic');
      }
    }
  }, [ytStatusQuery.data, setYtMusicStatus, setActiveProvider]);

  const isProviderConnected =
    activeProvider === 'ytmusic' ? ytMusicStatus.connected : connectionStatus.connected;

  const playbackQuery = useQuery({
    queryKey: ['music-playback', activeProvider],
    queryFn: async () => {
      if (!api) throw new Error('Electron bridge unavailable');
      return activeProvider === 'ytmusic'
        ? api.ytmusic.getCurrentPlayback()
        : api.spotify.getCurrentPlayback();
    },
    enabled: Boolean(api && isProviderConnected && !isDemoMode),
    refetchInterval: activeProvider === 'ytmusic' ? 1000 : 3000,
    retry: 1,
  });

  useEffect(() => {
    if (playbackQuery.data && !isDemoMode) {
      syncPlaybackClock({
        progressMs: playbackQuery.data.progressMs,
        durationMs: playbackQuery.data.track?.durationMs ?? 1,
        isPlaying: playbackQuery.data.isPlaying,
        trackId: playbackQuery.data.track?.id ?? null,
        forceSnap: false,
      });
      setPlayback(playbackQuery.data);
    }
  }, [playbackQuery.data, isDemoMode, setPlayback]);

  // Sync the zero-rerender 60fps playback clock whenever demo or optimistic playback changes
  useEffect(() => {
    syncPlaybackClock({
      progressMs: playback.progressMs,
      durationMs: playback.track?.durationMs ?? 1,
      isPlaying: playback.isPlaying,
      trackId: playback.track?.id ?? null,
      forceSnap: isDemoMode,
    });
  }, [
    playback.progressMs,
    playback.track?.id,
    playback.track?.durationMs,
    playback.isPlaying,
    playback.timestamp,
    isDemoMode,
  ]);

  // In demo mode, schedule a single timer for track end instead of ticking Zustand 10x/sec
  useEffect(() => {
    if (!isDemoMode || !playback.isPlaying || !playback.track) return;
    const remainingMs = Math.max(250, playback.track.durationMs - playback.progressMs);
    const timer = window.setTimeout(() => {
      demoControl('next', undefined, { autoAdvance: true });
    }, remainingMs);
    return () => window.clearTimeout(timer);
  }, [
    isDemoMode,
    playback.isPlaying,
    playback.track,
    playback.progressMs,
    playback.timestamp,
    demoControl,
  ]);

  const recentlyPlayedQuery = useQuery({
    queryKey: ['music-recently-played', activeProvider, isDemoMode, isProviderConnected],
    queryFn: async () => {
      if (isDemoMode || !api || !isProviderConnected) {
        return DEMO_RECENTLY_PLAYED;
      }
      return activeProvider === 'ytmusic'
        ? api.ytmusic.getRecentlyPlayed(24)
        : api.spotify.getRecentlyPlayed(24);
    },
    staleTime: activeProvider === 'ytmusic' ? 5_000 : 30_000,
  });

  const refreshAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['spotify-status'] });
    void queryClient.invalidateQueries({ queryKey: ['ytmusic-status'] });
    void queryClient.invalidateQueries({ queryKey: ['music-playback'] });
    void queryClient.invalidateQueries({ queryKey: ['music-recently-played'] });
  }, [queryClient]);

  return {
    isLoadingPlayback: playbackQuery.isLoading,
    playbackError: playbackQuery.error instanceof Error ? playbackQuery.error.message : null,
    recentlyPlayed: recentlyPlayedQuery.data ?? [],
    isLoadingRecent: recentlyPlayedQuery.isLoading,
    refreshAll,
  };
}
