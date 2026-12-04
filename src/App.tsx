import { useCallback, useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopModeBar } from '@/components/layout/TopModeBar';
import { PlaybackDock } from '@/components/playback/PlaybackDock';
import { VisualEngine } from '@/features/visualizers/VisualEngine';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useSpotifySync } from '@/hooks/useSpotifySync';
import { ConnectSpotifyPage } from '@/pages/ConnectSpotifyPage';
import { NowPlayingPage } from '@/pages/NowPlayingPage';
import { RecentlyPlayedPage } from '@/pages/RecentlyPlayedPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { VisualizersPage } from '@/pages/VisualizersPage';
import { WelcomePage } from '@/pages/WelcomePage';
import { getElectronAPI } from '@/services/electronBridge';
import { DEMO_TRACKS } from '@/services/mockSpotify';
import { useSonoraStore } from '@/store/useSonoraStore';
import { RecentlyPlayedItem } from '@/types/sonora';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const PAGE_EASE = [0.22, 1, 0.36, 1] as const;

function SonoraShell() {
  const api = getElectronAPI();
  const route = useSonoraStore((s) => s.route);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const demoControl = useSonoraStore((s) => s.demoControl);
  const loadSettings = useSonoraStore((s) => s.loadSettings);
  const autoHideHudInFullscreen = useSonoraStore((s) => s.settings.autoHideHudInFullscreen);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const isFullScreen = useSonoraStore((s) => s.windowState.isFullScreen);
  const setHudVisible = useSonoraStore((s) => s.setHudVisible);

  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const { recentlyPlayed, isLoadingRecent, refreshAll } = useSpotifySync();

  const handlePlaybackControl = useCallback(
    async (
      action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume',
      value?: number
    ) => {
      if (isDemoMode) {
        if (action !== 'volume') demoControl(action, value);
        return;
      }
      if (!api) return;
      const res = await api.spotify.controlPlayback(action, value);
      if (!res.ok && res.error) {
        toast.error('Playback error', { description: res.error });
      } else {
        setTimeout(refreshAll, 350);
      }
    },
    [api, demoControl, isDemoMode, refreshAll]
  );

  useKeyboardShortcuts((action) => {
    void handlePlaybackControl(action);
  });

  // Auto-hide HUD in fullscreen on mouse idle
  useEffect(() => {
    if (!isFullScreen || !autoHideHudInFullscreen) {
      setHudVisible(true);
      return;
    }

    const resetIdle = () => {
      setHudVisible(true);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
      }, 3000);
    };

    resetIdle();
    window.addEventListener('mousemove', resetIdle, { passive: true });
    window.addEventListener('mousedown', resetIdle, { passive: true });
    return () => {
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('mousedown', resetIdle);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [isFullScreen, autoHideHudInFullscreen, setHudVisible]);

  const handlePlayRecent = useCallback(
    async (item: RecentlyPlayedItem) => {
      if (isDemoMode) {
        const idx = DEMO_TRACKS.findIndex((t) => t.id === item.track.id);
        if (idx >= 0) {
          useSonoraStore.setState({ demoTrackIndex: idx, demoProgressMs: 0, demoIsPlaying: true });
          useSonoraStore.getState().enterDemoMode();
          toast.info(item.track.title, { description: item.track.artist });
        }
        return;
      }
      if (!api) return;
      const res = await api.spotify.controlPlayback('play', undefined, item.track.uri);
      if (!res.ok && res.error) {
        toast.error('Playback error', { description: res.error });
      } else {
        setRoute('now-playing');
        setTimeout(refreshAll, 400);
      }
    },
    [api, isDemoMode, refreshAll, setRoute]
  );

  const showDock =
    route !== 'welcome' &&
    route !== 'connect' &&
    route !== 'now-playing' &&
    route !== 'lyrics';
  const dimBackground =
    route === 'settings' ||
    route === 'recently-played' ||
    route === 'visualizers' ||
    route === 'connect';

  const pageKey = route === 'lyrics' ? 'now-playing' : route;

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <main className="relative flex h-screen w-screen overflow-hidden bg-void text-white select-none">
        {/* Full-Bleed Persistent 3D Visual Engine across entire window */}
        <div className="fixed inset-0 z-0">
          <VisualEngine modeOverride={route === 'welcome' ? 'universe' : undefined} />
          <div
            className={`pointer-events-none absolute inset-0 bg-void/72 transition-opacity duration-500 ease-out will-change-[opacity] ${
              dimBackground ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </div>

        {/* Floating Left Sidebar */}
        <div className="relative z-40 hidden md:flex h-full p-3.5 pr-0">
          <Sidebar />
        </div>

        {/* Main Content Stage */}
        <div className="relative z-10 flex flex-1 flex-col min-w-0 h-full overflow-hidden">
          <TopModeBar />

          <div className="relative z-10 flex flex-1 flex-col min-h-0 w-full overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={pageKey}
                initial={{ opacity: 0, y: 10, scale: 0.992 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.995 }}
                transition={{ duration: 0.24, ease: PAGE_EASE }}
                className="flex flex-1 flex-col min-h-0 w-full h-full will-change-[transform,opacity]"
              >
                {route === 'welcome' && <WelcomePage />}
                {route === 'connect' && <ConnectSpotifyPage onConnected={refreshAll} />}
                {(route === 'now-playing' || route === 'lyrics') && (
                  <NowPlayingPage
                    onControl={(action, val) => void handlePlaybackControl(action, val)}
                  />
                )}
                {route === 'visualizers' && <VisualizersPage />}
                {route === 'recently-played' && (
                  <RecentlyPlayedPage
                    items={recentlyPlayed}
                    isLoading={isLoadingRecent}
                    onPlayTrack={(item) => void handlePlayRecent(item)}
                  />
                )}
                {route === 'settings' && <SettingsPage />}
              </motion.div>
            </AnimatePresence>
          </div>

          <AnimatePresence>
            {showDock && (
              <PlaybackDock
                onControl={(action, val) => void handlePlaybackControl(action, val)}
              />
            )}
          </AnimatePresence>
        </div>

        <GlassToaster side="bottom" align="end" gather={false} title="Sonora" />
      </main>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SonoraShell />
    </QueryClientProvider>
  );
}
