import { useQuery } from '@tanstack/react-query';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { LyricsResult } from '@/types/cleflyric';

export function useLyricsQuery() {
  const api = getElectronAPI();
  const track = useCleflyricStore((s) => s.playback.track);
  const enableLicensedLyrics = useCleflyricStore((s) => s.settings.enableLicensedLyrics);
  const lyricsProviderUrl = useCleflyricStore((s) => s.settings.lyricsProviderUrl);

  return useQuery<LyricsResult | null>({
    queryKey: ['lyrics', track?.id, track?.title, track?.artist, enableLicensedLyrics, lyricsProviderUrl],
    enabled: Boolean(track),
    placeholderData: (previousData) =>
      previousData && previousData.trackId === track?.id ? previousData : undefined,
    staleTime: 1000 * 60 * 10,
    gcTime: 1000 * 60 * 30,
    queryFn: async () => {
      if (!track) return null;

      if (!api) {
        return {
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          source: 'unavailable',
          providerName: 'Desktop Required',
          isSynced: false,
          lines: [],
          notice: 'Connect Spotify or YouTube Music in the CLEFLYRIC desktop app to load synced lyrics.',
        };
      }

      return api.lyrics.fetchForTrack({
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationMs: track.durationMs,
        isDemo: false,
      });
    },
  });
}
