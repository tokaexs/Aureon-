import { useQuery } from '@tanstack/react-query';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { LyricsResult } from '@/types/sonora';

export function useLyricsQuery() {
  const api = getElectronAPI();
  const track = useSonoraStore((s) => s.playback.track);
  const enableLicensedLyrics = useSonoraStore((s) => s.settings.enableLicensedLyrics);
  const lyricsProviderUrl = useSonoraStore((s) => s.settings.lyricsProviderUrl);

  return useQuery<LyricsResult | null>({
    queryKey: ['lyrics', track?.id, track?.durationMs, enableLicensedLyrics, lyricsProviderUrl],
    enabled: Boolean(track),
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
          notice: 'Connect Spotify or YouTube Music in the AUREON desktop app to load synced lyrics.',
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
