import { useCallback, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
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

function SonoraShell() {
  const api = getElectronAPI();
  const route = useSonoraStore((s) => s.route);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const demoControl = useSonoraStore((s) => s.demoControl);
  const loadSettings = useSonoraStore((s) => s.loadSettings);
  const settings = useSonoraStore((s) => s.settings);
  const windowState = useSonoraStore((s) => s.windowState);
  const setHudVisible = useSonoraStore((s) => s.setHudVisible);

  const [controlError, setControlError] = useState<string | null>(null);
  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const { interpolatedMs, recentlyPlayed, isLoadingRecent, refreshAll } = useSpotifySync();

  const handlePlaybackControl = useCallback(
    async (
      action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume',
      value?: number
    ) => {
      setControlError(null);
      if (isDemoMode) {
        if (action !== 'volume') demoControl(action, value);
        return;
      }
      if (!api) return;
      const res = await api.spotify.controlPlayback(action, value);
      if (!res.ok && res.error) {
        setControlError(res.error);
        setTimeout(() => setControlError(null), 4000);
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
    if (!windowState.isFullScreen || !settings.autoHideHudInFullscreen) {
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
    window.addEventListener('mousemove', resetIdle);
    window.addEventListener('mousedown', resetIdle);
    return () => {
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('mousedown', resetIdle);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [windowState.isFullScreen, settings.autoHideHudInFullscreen, setHudVisible]);

  const handlePlayRecent = async (item: RecentlyPlayedItem) => {
    if (isDemoMode) {
      const idx = DEMO_TRACKS.findIndex((t) => t.id === item.track.id);
      if (idx >= 0) {
        useSonoraStore.setState({ demoTrackIndex: idx, demoProgressMs: 0, demoIsPlaying: true });
        useSonoraStore.getState().enterDemoMode();
      }
      return;
    }
    if (!api) return;
    const res = await api.spotify.controlPlayback('play', undefined, item.track.uri);
    if (!res.ok && res.error) {
      setControlError(res.error);
      setTimeout(() => setControlError(null), 4000);
    } else {
      setRoute('now-playing');
      setTimeout(refreshAll, 400);
    }
  };

  const showDock =
    route !== 'welcome' &&
    route !== 'connect' &&
    route !== 'now-playing' &&
    route !== 'lyrics';
  const dimBackground =
    route === 'settings' || route === 'recently-played' || route === 'visualizers' || route === 'connect';

  return (
    <main className="relative flex h-screen w-screen overflow-hidden bg-void text-white select-none">
      {/* Full-Bleed Persistent 3D Visual Engine across entire window */}
      <div className="fixed inset-0 z-0">
        <VisualEngine modeOverride={route === 'welcome' ? 'universe' : undefined} />
        <div
          className={`pointer-events-none absolute inset-0 bg-void/72 transition-opacity duration-700 ${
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

        <AnimatePresence mode="wait">
          <motion.div
            key={route}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="relative z-10 flex flex-1 flex-col min-h-0 w-full"
          >
            {route === 'welcome' && <WelcomePage />}
            {route === 'connect' && <ConnectSpotifyPage onConnected={refreshAll} />}
            {(route === 'now-playing' || route === 'lyrics') && (
              <NowPlayingPage
                progressMs={interpolatedMs}
                onControl={(action, val) => void handlePlaybackControl(action, val)}
                controlError={controlError}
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

        {showDock && (
          <PlaybackDock
            progressMs={interpolatedMs}
            onControl={(action, val) => void handlePlaybackControl(action, val)}
            controlError={controlError}
          />
        )}
      </div>
    </main>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SonoraShell />
    </QueryClientProvider>
  );
}
