import { useQuery } from '@tanstack/react-query';
import { getElectronAPI } from '@/services/electronBridge';
import { DEMO_LYRICS_MAP } from '@/services/mockSpotify';
import { useSonoraStore } from '@/store/useSonoraStore';
import { LyricsResult } from '@/types/sonora';

export function useLyricsQuery() {
  const api = getElectronAPI();
  const track = useSonoraStore((s) => s.playback.track);
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const enableLicensedLyrics = useSonoraStore((s) => s.settings.enableLicensedLyrics);
  const lyricsProviderUrl = useSonoraStore((s) => s.settings.lyricsProviderUrl);

  return useQuery<LyricsResult | null>({
    queryKey: ['lyrics', track?.id, isDemoMode, enableLicensedLyrics, lyricsProviderUrl],
    enabled: Boolean(track),
    staleTime: 1000 * 60 * 10,
    queryFn: async () => {
      if (!track) return null;

      if (isDemoMode && !api) {
        const lines = DEMO_LYRICS_MAP[track.id] || DEMO_LYRICS_MAP['demo-1'];
        return {
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          source: 'mock-demo',
          providerName: 'SONORA Demo Lyrics (Mock)',
          isSynced: true,
          lines,
          notice:
            'Demo mode uses clearly labeled mock lyrics for previewing the Lyrics experience.',
        };
      }

      if (!api) {
        return {
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          source: 'unavailable',
          providerName: 'Desktop Required',
          isSynced: false,
          lines: [],
          notice: 'Run SONORA desktop app or enter Demo Mode to preview synced lyrics.',
        };
      }

      return api.lyrics.fetchForTrack({
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationMs: track.durationMs,
        isDemo: isDemoMode,
      });
    },
  });
}
