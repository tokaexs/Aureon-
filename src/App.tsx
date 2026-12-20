import { Suspense, lazy, useCallback, useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';
import { FullscreenAura } from '@/components/layout/FullscreenAura';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopModeBar } from '@/components/layout/TopModeBar';
import { GlobalSearchModal } from '@/components/playback/GlobalSearchModal';
import { MiniPlayerOverlay } from '@/components/playback/MiniPlayerOverlay';
import { PlaybackDock } from '@/components/playback/PlaybackDock';
import { QueueDrawer } from '@/components/playback/QueueDrawer';
import { VisualEngine } from '@/features/visualizers/VisualEngine';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useSpotifySync } from '@/hooks/useSpotifySync';
import { LyricsPage } from '@/pages/LyricsPage';
import { NowPlayingPage } from '@/pages/NowPlayingPage';
import { PlaylistsPage } from '@/pages/PlaylistsPage';
import { WelcomePage } from '@/pages/WelcomePage';
import { getElectronAPI } from '@/services/electronBridge';
import { selectShouldHideFullscreenHud, useSonoraStore } from '@/store/useSonoraStore';
import { RecentlyPlayedItem } from '@/types/sonora';
import { getLiveProgressMs, syncPlaybackClock } from '@/utils/playbackClock';
import { pageTransition, pageVariants } from '@/utils/motion';

const ConnectSpotifyPage = lazy(() =>
  import('@/pages/ConnectSpotifyPage').then((m) => ({ default: m.ConnectSpotifyPage }))
);
const RecentlyPlayedPage = lazy(() =>
  import('@/pages/RecentlyPlayedPage').then((m) => ({ default: m.RecentlyPlayedPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const VisualizersPage = lazy(() =>
  import('@/pages/VisualizersPage').then((m) => ({ default: m.VisualizersPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export type PlaybackAction =
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'seek'
  | 'volume'
  | 'shuffle'
  | 'repeat';

function SonoraShell() {
  const api = getElectronAPI();
  const route = useSonoraStore((s) => s.route);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const setShuffleOn = useSonoraStore((s) => s.setShuffleOn);
  const setRepeatState = useSonoraStore((s) => s.setRepeatState);
  const loadSettings = useSonoraStore((s) => s.loadSettings);
  const autoHideHudInFullscreen = useSonoraStore((s) => s.settings.autoHideHudInFullscreen);
  const reducedMotion = useSonoraStore((s) => s.settings.reducedMotion);
  const performanceMode = useSonoraStore((s) => s.settings.performanceMode);
  const isFullScreen = useSonoraStore((s) => s.windowState.isFullScreen);
  const windowState = useSonoraStore((s) => s.windowState);
  const miniPlayer = useSonoraStore((s) => s.miniPlayer);
  const searchOpen = useSonoraStore((s) => s.searchOpen);
  const queueOpen = useSonoraStore((s) => s.queueOpen);
  const shouldHideHud = useSonoraStore(selectShouldHideFullscreenHud);
  const connected = useSonoraStore(
    (s) => s.connectionStatus.connected || s.ytMusicStatus.connected
  );
  const setHudVisible = useSonoraStore((s) => s.setHudVisible);

  const idleTimerRef = useRef<number | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const volumeTimerRef = useRef<number | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    return () => {
      if (volumeTimerRef.current) window.clearTimeout(volumeTimerRef.current);
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const { recentlyPlayed, isLoadingRecent, refreshAll } = useSpotifySync();

  const scheduleRefresh = useCallback(
    (delayMs = 350) => {
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        refreshAll();
      }, delayMs);
    },
    [refreshAll]
  );

  useEffect(() => {
    const onRefreshPlayback = (e: Event) => {
      const detail = (e as CustomEvent<{ delayMs?: number }>).detail;
      scheduleRefresh(detail?.delayMs ?? 350);
    };
    window.addEventListener('sonora:refresh-playback', onRefreshPlayback);
    return () => window.removeEventListener('sonora:refresh-playback', onRefreshPlayback);
  }, [scheduleRefresh]);

  const handlePlaybackControl = useCallback(
    async (action: PlaybackAction, value?: number) => {
      if (action === 'shuffle') {
        const nextShuffle = typeof value === 'number' ? value > 0 : !useSonoraStore.getState().shuffleOn;
        setShuffleOn(nextShuffle);
        if (!api) return;
        const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
        const res = await providerApi.controlPlayback('shuffle', nextShuffle ? 1 : 0);
        if (!res.ok && res.error) {
          toast.error('Shuffle error', { description: res.error });
          scheduleRefresh(150);
        } else {
          scheduleRefresh(300);
        }
        return;
      }

      if (action === 'repeat') {
        const current = useSonoraStore.getState().repeatState;
        const nextMode =
          value === 2
            ? 'track'
            : value === 1
              ? 'context'
              : value === 0
                ? 'off'
                : current === 'off'
                  ? 'context'
                  : current === 'context'
                    ? 'track'
                    : 'off';
        setRepeatState(nextMode);
        if (!api) return;
        const enumVal = nextMode === 'track' ? 2 : nextMode === 'context' ? 1 : 0;
        const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
        const res = await providerApi.controlPlayback('repeat', enumVal);
        if (!res.ok && res.error) {
          toast.error('Repeat error', { description: res.error });
          scheduleRefresh(150);
        } else {
          scheduleRefresh(300);
        }
        return;
      }

      if (!api) return;

      if (action === 'volume' && typeof value === 'number') {
        const clamped = Math.min(100, Math.max(0, Math.round(value)));
        if (volumeTimerRef.current) window.clearTimeout(volumeTimerRef.current);
        volumeTimerRef.current = window.setTimeout(async () => {
          volumeTimerRef.current = null;
          const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
          const res = await providerApi.controlPlayback('volume', clamped);
          if (!res.ok && res.error) {
            toast.error('Volume error', { description: res.error });
          }
        }, 140);
        return;
      }

      const current = useSonoraStore.getState().playback;
      if (action === 'play' || action === 'pause') {
        const nextPlaying = action === 'play';
        const liveMs = getLiveProgressMs();
        syncPlaybackClock({
          progressMs: liveMs,
          durationMs: current.track?.durationMs ?? 1,
          isPlaying: nextPlaying,
          trackId: current.track?.id ?? null,
          forceSnap: true,
        });
        useSonoraStore.setState({
          playback: { ...current, isPlaying: nextPlaying, progressMs: liveMs, timestamp: Date.now() },
        });
      } else if (action === 'seek' && typeof value === 'number') {
        const clamped = Math.max(0, Math.min(current.track?.durationMs ?? value, Math.round(value)));
        syncPlaybackClock({
          progressMs: clamped,
          durationMs: current.track?.durationMs ?? 1,
          isPlaying: current.isPlaying,
          trackId: current.track?.id ?? null,
          forceSnap: true,
        });
      }

      const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
      const res = await providerApi.controlPlayback(action, value);
      if (!res.ok && res.error) {
        toast.error('Playback error', { description: res.error });
        scheduleRefresh(100);
      } else {
        scheduleRefresh(action === 'next' || action === 'previous' ? 450 : 600);
      }
    },
    [activeProvider, api, scheduleRefresh, setRepeatState, setShuffleOn]
  );

  useKeyboardShortcuts(handlePlaybackControl);

  useEffect(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }

    if (!isFullScreen || !autoHideHudInFullscreen) {
      lastPointerRef.current = null;
      setHudVisible(true);
      return;
    }

    if (searchOpen || queueOpen) {
      setHudVisible(true);
      return;
    }

    const scheduleHide = () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        idleTimerRef.current = null;
        setHudVisible(false);
      }, 3000);
    };

    const wakeHud = () => {
      setHudVisible(true);
      scheduleHide();
    };

    const onPointerMove = (e: PointerEvent) => {
      const prev = lastPointerRef.current;
      if (prev && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 6) {
        return;
      }
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      wakeHud();
    };

    wakeHud();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', wakeHud, { passive: true });
    window.addEventListener('keydown', wakeHud, { passive: true });
    window.addEventListener('wheel', wakeHud, { passive: true });
    window.addEventListener('touchstart', wakeHud, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', wakeHud);
      window.removeEventListener('keydown', wakeHud);
      window.removeEventListener('wheel', wakeHud);
      window.removeEventListener('touchstart', wakeHud);
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [isFullScreen, autoHideHudInFullscreen, searchOpen, queueOpen, setHudVisible]);

  const handlePlayRecent = useCallback(
    async (item: RecentlyPlayedItem) => {
      if (!api) {
        toast.info('Connect Spotify or YouTube Music to play tracks');
        return;
      }
      const providerApi = activeProvider === 'ytmusic' ? api.ytmusic : api.spotify;
      const res = await providerApi.controlPlayback('play', undefined, item.track.uri);
      if (!res.ok && res.error) {
        toast.error('Playback error', { description: res.error });
      } else {
        setRoute('now-playing');
        scheduleRefresh(400);
      }
    },
    [activeProvider, api, scheduleRefresh, setRoute]
  );

  const showDock =
    (route !== 'welcome' || connected) &&
    route !== 'connect' &&
    route !== 'now-playing';
  const dimBackground =
    (route === 'welcome' && connected) ||
    route === 'settings' ||
    route === 'recently-played' ||
    route === 'visualizers' ||
    route === 'playlists' ||
    route === 'connect';

  const modeOverride =
    route === 'welcome'
      ? 'universe'
      : route === 'lyrics'
        ? visualizer === 'star' ||
          visualizer === 'particle-dissolve' ||
          visualizer === 'watercolor' ||
          visualizer === 'scrapbook' ||
          visualizer === 'kinetic-flow' ||
          visualizer === 'neon-cards' ||
          visualizer === 'dj' ||
          visualizer === 'plasma-wave' ||
          visualizer === 'doom' ||
          visualizer === 'lyric-cover' ||
          visualizer === 'desktop-editorial' ||
          visualizer === 'studio-ui' ||
          visualizer === 'code-ide' ||
          visualizer === 'crt-code' ||
          visualizer === 'orbit-kinetic' ||
          visualizer === 'periodic-table' ||
          visualizer === 'hogwarts'
          ? visualizer
          : 'lyrics'
        : undefined;

  const spanInset =
    windowState.isSpanningMonitors && windowState.primaryDisplayInset
      ? windowState.primaryDisplayInset
      : null;

  const isInteractive3D =
    route === 'now-playing' && (visualizer === 'universe' || visualizer === 'dj');
  const isVisualStageActive =
    route === 'welcome' || route === 'now-playing' || route === 'lyrics' || route === 'visualizers';

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <main
        data-performance-mode={performanceMode}
        data-reduced-motion={reducedMotion}
        data-contrast-safe="true"
        className={`relative flex h-screen w-screen overflow-hidden bg-void text-white select-none ${
          shouldHideHud ? 'cursor-none' : ''
        }`}
      >
        {/* Full-Bleed Persistent 3D Visual Engine across entire window / all monitors */}
        <div className="fixed inset-0 z-0">
          <VisualEngine modeOverride={modeOverride} isActive={isVisualStageActive} />
          <div
            className={`pointer-events-none absolute inset-0 bg-void/72 transition-opacity duration-500 ease-out will-change-[opacity] ${
              dimBackground ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <FullscreenAura />
        </div>

        {/* Interactive UI Chrome anchored to the primary monitor when spanning mixed displays */}
        <div
          className={`relative z-10 flex h-full w-full min-w-0 overflow-hidden ${
            isInteractive3D ? 'pointer-events-none' : ''
          }`}
          style={
            spanInset
              ? {
                  paddingTop: spanInset.top,
                  paddingRight: spanInset.right,
                  paddingBottom: spanInset.bottom,
                  paddingLeft: spanInset.left,
                }
              : undefined
          }
        >
          {/* Floating Left Sidebar */}
          {(route !== 'welcome' || connected) && !miniPlayer && (
            <div
              className={`relative z-40 hidden md:flex h-full shrink-0 pointer-events-auto ${
                shouldHideHud ? 'p-0' : 'p-3.5 pr-0'
              }`}
            >
              <Sidebar />
            </div>
          )}

          {/* Main Content Stage */}
          <div
            className={`relative z-10 flex flex-1 flex-col min-w-0 h-full overflow-hidden ${
              isInteractive3D ? 'pointer-events-none' : ''
            }`}
          >
            <div className="pointer-events-auto">
              <TopModeBar />
            </div>

            <div
              className={`relative z-10 flex flex-1 flex-col min-h-0 w-full overflow-hidden ${
                isInteractive3D ? 'pointer-events-none' : ''
              }`}
            >
              <Suspense fallback={null}>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={route}
                    variants={pageVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={pageTransition}
                    className={`flex flex-1 flex-col min-h-0 w-full h-full will-change-[transform,opacity] ${
                      isInteractive3D ? 'pointer-events-none' : ''
                    }`}
                  >
                    {route === 'welcome' && <WelcomePage />}
                    {route === 'connect' && <ConnectSpotifyPage onConnected={refreshAll} />}
                    {route === 'now-playing' && (
                      <NowPlayingPage
                        onControl={(action, val) => void handlePlaybackControl(action, val)}
                      />
                    )}
                    {route === 'lyrics' && <LyricsPage />}
                    {route === 'visualizers' && <VisualizersPage />}
                    {route === 'playlists' && <PlaylistsPage />}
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
              </Suspense>
            </div>

            <AnimatePresence>
              {showDock && !miniPlayer && (
                <PlaybackDock
                  onControl={(action, val) => void handlePlaybackControl(action, val)}
                />
              )}
            </AnimatePresence>
          </div>
        </div>

        <GlobalSearchModal />
        <QueueDrawer />
        {!isInteractive3D && (
          <MiniPlayerOverlay
            onControl={(action, val) => void handlePlaybackControl(action, val)}
          />
        )}

        <GlassToaster side="bottom" align="end" gather={false} title="Aureon" />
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
