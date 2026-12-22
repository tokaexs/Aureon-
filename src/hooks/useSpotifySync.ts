import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { syncPlaybackClock } from '@/utils/playbackClock';

export function useSpotifySync() {
  const api = getElectronAPI();
  const queryClient = useQueryClient();
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const setActiveProvider = useCleflyricStore((s) => s.setActiveProvider);
  const connectionStatus = useCleflyricStore((s) => s.connectionStatus);
  const setConnectionStatus = useCleflyricStore((s) => s.setConnectionStatus);
  const ytMusicStatus = useCleflyricStore((s) => s.ytMusicStatus);
  const setYtMusicStatus = useCleflyricStore((s) => s.setYtMusicStatus);
  const setPlayback = useCleflyricStore((s) => s.setPlayback);
  const registerTracks = useCleflyricStore((s) => s.registerTracks);
  const setSpotifyPlaylists = useCleflyricStore((s) => s.setSpotifyPlaylists);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const hasAutoRedirectedRef = useRef(false);
  const playbackRttMsRef = useRef(0);
  const playbackRequestStartedAtRef = useRef(0);

  const statusQuery = useQuery({
    queryKey: ['spotify-status'],
    queryFn: async () => {
      if (!api) return useCleflyricStore.getState().connectionStatus;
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
        useCleflyricStore.getState().route === 'welcome'
      ) {
        hasAutoRedirectedRef.current = true;
        setRoute('now-playing');
      }
    }
  }, [statusQuery.data, setConnectionStatus, setRoute]);

  const ytStatusQuery = useQuery({
    queryKey: ['ytmusic-status'],
    queryFn: async () => {
      if (!api) return useCleflyricStore.getState().ytMusicStatus;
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
        !useCleflyricStore.getState().connectionStatus.connected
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
      const requestStartedAt = performance.now();
      playbackRequestStartedAtRef.current = requestStartedAt;
      const playback = activeProvider === 'ytmusic'
        ? await api.ytmusic.getCurrentPlayback()
        : await api.spotify.getCurrentPlayback();
      playbackRttMsRef.current = performance.now() - requestStartedAt;
      return playback;
    },
    enabled: Boolean(api && isProviderConnected),
    refetchInterval: activeProvider === 'ytmusic' ? 1400 : 3000,
    retry: 1,
  });

  useEffect(() => {
    if (playbackQuery.data) {
      const incomingTrackId = playbackQuery.data.track?.id ?? null;
      const shouldSkipZeroSnap =
        activeProvider === 'ytmusic' &&
        playbackQuery.data.isPlaying &&
        playbackQuery.data.progressMs === 0;
      syncPlaybackClock({
        progressMs: playbackQuery.data.progressMs,
        durationMs: playbackQuery.data.track?.durationMs ?? 1,
        isPlaying: playbackQuery.data.isPlaying,
        trackId: incomingTrackId,
        forceSnap: false,
        sampledAt: playbackQuery.data.timestamp,
        skipDriftNudge: shouldSkipZeroSnap,
        requestStartedAt: playbackRequestStartedAtRef.current,
        rttMs: playbackRttMsRef.current,
      });
      setPlayback(playbackQuery.data);
    }
  }, [playbackQuery.data, setPlayback, activeProvider]);

  const recentlyPlayedQuery = useQuery({
    queryKey: ['music-recently-played', activeProvider, isProviderConnected],
    queryFn: async () => {
      if (!api || !isProviderConnected) {
        return [];
      }
      return activeProvider === 'ytmusic'
        ? api.ytmusic.getRecentlyPlayed(24)
        : api.spotify.getRecentlyPlayed(24);
    },
    enabled: Boolean(api && isProviderConnected),
    staleTime: activeProvider === 'ytmusic' ? 5_000 : 30_000,
  });

  useEffect(() => {
    if (recentlyPlayedQuery.data && recentlyPlayedQuery.data.length > 0) {
      registerTracks(recentlyPlayedQuery.data.map((r) => r.track));
    }
  }, [recentlyPlayedQuery.data, registerTracks]);

  const spotifyPlaylistsQuery = useQuery({
    queryKey: ['spotify-playlists', connectionStatus.connected],
    queryFn: async () => {
      if (!api || !connectionStatus.connected) return [];
      return api.spotify.getPlaylists(25);
    },
    enabled: Boolean(api && connectionStatus.connected),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    if (spotifyPlaylistsQuery.data) {
      setSpotifyPlaylists(spotifyPlaylistsQuery.data);
    }
  }, [spotifyPlaylistsQuery.data, setSpotifyPlaylists]);

  const refreshAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['spotify-status'] });
    void queryClient.invalidateQueries({ queryKey: ['ytmusic-status'] });
    void queryClient.invalidateQueries({ queryKey: ['music-playback'] });
    void queryClient.invalidateQueries({ queryKey: ['music-recently-played'] });
    void queryClient.invalidateQueries({ queryKey: ['spotify-playlists'] });
  }, [queryClient]);

  return {
    isLoadingPlayback: playbackQuery.isLoading,
    playbackError: playbackQuery.error instanceof Error ? playbackQuery.error.message : null,
    recentlyPlayed: recentlyPlayedQuery.data ?? [],
    isLoadingRecent: recentlyPlayedQuery.isLoading,
    refreshAll,
  };
}
