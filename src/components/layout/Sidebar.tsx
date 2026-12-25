import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import {
  Clock,
  Disc3,
  ExternalLink,
  Home,
  Layers,
  ListMusic,
  MicVocal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
} from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { CleflyricLogo } from '@/components/ui/CleflyricLogo';
import { useSidebarMetrics } from '@/hooks/useSidebarMetrics';
import { getElectronAPI } from '@/services/electronBridge';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { ScreenRoute } from '@/types/cleflyric';
import {
  MOTION_EASE_OUT,
  controlSpring,
  drawerTransition,
  sidebarSpring,
} from '@/utils/motion';

const PRIMARY_NAV: Array<{
  id: ScreenRoute;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'welcome', label: 'Home', icon: Home },
  { id: 'now-playing', label: 'Now Playing', icon: Disc3 },
  { id: 'lyrics', label: 'Lyrics', icon: MicVocal },
  { id: 'visualizers', label: 'Visualizers', icon: Layers },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'recently-played', label: 'Recently Played', icon: Clock },
];

export function Sidebar() {
  const route = useCleflyricStore((s) => s.route);
  const lastNonSettingsRoute = useCleflyricStore((s) => s.lastNonSettingsRoute);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const playlists = useCleflyricStore((s) => s.playlists);
  const knownTracks = useCleflyricStore((s) => s.knownTracks);
  const selectedPlaylistId = useCleflyricStore((s) => s.selectedPlaylistId);
  const setSelectedPlaylistId = useCleflyricStore((s) => s.setSelectedPlaylistId);
  const setOpenCreatePlaylist = useCleflyricStore((s) => s.setOpenCreatePlaylist);
  const activeProvider = useCleflyricStore((s) => s.activeProvider);
  const connectionStatus = useCleflyricStore((s) => s.connectionStatus);
  const ytMusicStatus = useCleflyricStore((s) => s.ytMusicStatus);
  const windowState = useCleflyricStore((s) => s.windowState);
  const sidebarCollapsed = useCleflyricStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useCleflyricStore((s) => s.toggleSidebarCollapsed);
  const reducedMotion = useCleflyricStore((s) => s.settings.reducedMotion);
  const osReducedMotion = useReducedMotion();
  const shouldHideFullscreenHud = useCleflyricStore(selectShouldHideFullscreenHud);

  const { sidebarWidth } = useSidebarMetrics(sidebarCollapsed);
  const [tooltip, setTooltip] = useState<{ label: string; x: number; y: number } | null>(null);

  const prefersReducedMotion = Boolean(reducedMotion || osReducedMotion);

  const widthTransition = prefersReducedMotion
    ? { duration: 0, ease: 'easeOut' as const }
    : sidebarSpring;

  const labelTransition = prefersReducedMotion
    ? { duration: 0.12, ease: 'easeOut' as const }
    : {
        duration: sidebarCollapsed ? 0.14 : 0.18,
        delay: sidebarCollapsed ? 0 : 0.06,
        ease: MOTION_EASE_OUT,
      };

  const iconMorphTransition = {
    duration: prefersReducedMotion ? 0.12 : 0.18,
    ease: MOTION_EASE_OUT,
  };

  const connected = connectionStatus.connected || ytMusicStatus.connected;
  const hidden = (route === 'welcome' && !connected) || shouldHideFullscreenHud;
  const isMac = windowState.platform === 'darwin';
  const hasYtWindowButton = activeProvider === 'ytmusic' && ytMusicStatus.connected;

  const statusLabel = hasYtWindowButton
    ? 'YT Music'
    : connectionStatus.connected
      ? 'Spotify Live'
      : 'Connect';

  useEffect(() => {
    setTooltip(null);
  }, [sidebarCollapsed, hidden]);

  const showTooltip = (label: string, element: HTMLElement) => {
    if (!sidebarCollapsed || hidden) return;
    const rect = element.getBoundingClientRect();
    setTooltip({ label, x: rect.right + 10, y: rect.top + rect.height / 2 });
  };

  const hideTooltip = () => setTooltip(null);

  const handleOpenPlaylist = (playlistId: string) => {
    setSelectedPlaylistId(playlistId);
    setOpenCreatePlaylist(false);
    setRoute('playlists');
  };

  const handleCreatePlaylist = () => {
    setOpenCreatePlaylist(true);
    setRoute('playlists');
  };

  return (
    <>
      <AnimatePresence>
        {!hidden && (
          <motion.aside
            initial={{
              opacity: 0,
              x: prefersReducedMotion ? 0 : -24,
              width: sidebarWidth,
            }}
            animate={{
              opacity: 1,
              x: 0,
              width: sidebarWidth,
            }}
            exit={{
              opacity: 0,
              x: prefersReducedMotion ? 0 : -24,
            }}
            transition={{
              opacity: prefersReducedMotion
                ? { duration: 0.12, ease: 'easeOut' }
                : drawerTransition,
              x: prefersReducedMotion ? { duration: 0 } : drawerTransition,
              width: widthTransition,
            }}
            className="pointer-events-auto isolate relative flex h-full shrink-0 flex-col justify-between rounded-[24px] cleflyric-glass-panel px-[9px] py-4 overflow-hidden select-none will-change-[transform,opacity]"
          >
            <div
              onScroll={hideTooltip}
              className="flex flex-col min-h-0 flex-1 overflow-y-auto overflow-x-hidden no-scrollbar"
            >
              {/* Brand Header (Zero Logo Shift, Smooth Toggle Glide & Tagline Collapse) */}
              <div
                className={`app-drag-region relative pb-3 ${
                  isMac && !windowState.isFullScreen ? 'pt-7' : 'pt-1'
                }`}
              >
                <div className="relative">
                  <div className="flex h-8 items-center gap-2 overflow-hidden px-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center">
                      <CleflyricLogo className="h-6 w-6 shrink-0" />
                    </span>
                    <motion.span
                      initial={false}
                      aria-hidden={sidebarCollapsed}
                      animate={{
                        opacity: sidebarCollapsed ? 0 : 1,
                        x: prefersReducedMotion ? 0 : sidebarCollapsed ? -6 : 0,
                      }}
                      transition={labelTransition}
                      className="whitespace-nowrap pr-9 font-display text-sm font-bold tracking-[0.2em] text-white"
                    >
                      CLEFLYRIC
                    </motion.span>
                  </div>

                  <motion.button
                    type="button"
                    initial={false}
                    animate={{ y: sidebarCollapsed ? 40 : 0 }}
                    transition={widthTransition}
                    onClick={toggleSidebarCollapsed}
                    onMouseEnter={(e) =>
                      showTooltip('Expand sidebar', e.currentTarget)
                    }
                    onMouseLeave={hideTooltip}
                    onFocus={(e) =>
                      showTooltip('Expand sidebar', e.currentTarget)
                    }
                    onBlur={hideTooltip}
                    aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    title={sidebarCollapsed ? undefined : 'Collapse sidebar'}
                    className="app-no-drag absolute top-0 right-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white transition-colors"
                  >
                    <motion.span
                      initial={false}
                      className="absolute inset-0 flex items-center justify-center"
                      animate={{
                        opacity: sidebarCollapsed ? 1 : 0,
                        rotate: prefersReducedMotion ? 0 : sidebarCollapsed ? 0 : -90,
                        scale: prefersReducedMotion ? 1 : sidebarCollapsed ? 1 : 0.85,
                      }}
                      transition={iconMorphTransition}
                    >
                      <PanelLeftOpen className="h-4 w-4" />
                    </motion.span>
                    <motion.span
                      initial={false}
                      className="absolute inset-0 flex items-center justify-center"
                      animate={{
                        opacity: sidebarCollapsed ? 0 : 1,
                        rotate: prefersReducedMotion ? 0 : sidebarCollapsed ? 90 : 0,
                        scale: prefersReducedMotion ? 1 : sidebarCollapsed ? 0.85 : 1,
                      }}
                      transition={iconMorphTransition}
                    >
                      <PanelLeftClose className="h-4 w-4" />
                    </motion.span>
                  </motion.button>

                  <motion.div
                    initial={false}
                    aria-hidden={sidebarCollapsed}
                    animate={{
                      height: sidebarCollapsed ? 0 : 18,
                      marginTop: sidebarCollapsed ? 0 : 6,
                      opacity: sidebarCollapsed ? 0 : 1,
                      x: prefersReducedMotion ? 0 : sidebarCollapsed ? -6 : 0,
                    }}
                    transition={{
                      opacity: labelTransition,
                      x: labelTransition,
                      height: widthTransition,
                      marginTop: widthTransition,
                    }}
                    className="overflow-hidden px-2"
                  >
                    <p className="whitespace-nowrap text-[8px] font-medium leading-[18px] tracking-[0.14em] uppercase text-white/40">
                      YOUR MUSIC. YOUR VISUAL UNIVERSE.
                    </p>
                  </motion.div>

                  <motion.div
                    aria-hidden="true"
                    initial={false}
                    animate={{ height: sidebarCollapsed ? 40 : 0 }}
                    transition={widthTransition}
                    className="pointer-events-none"
                  />
                </div>
              </div>

              {/* Navigation Links */}
              <nav aria-label="Main navigation" className="space-y-1">
                {PRIMARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setRoute(item.id)}
                      aria-current={active ? 'page' : undefined}
                      aria-label={sidebarCollapsed ? item.label : undefined}
                      onMouseEnter={(e) => showTooltip(item.label, e.currentTarget)}
                      onMouseLeave={hideTooltip}
                      onFocus={(e) => showTooltip(item.label, e.currentTarget)}
                      onBlur={hideTooltip}
                      className={`relative flex h-10 w-full items-center gap-1.5 overflow-hidden rounded-xl px-2 text-[13px] font-medium transition-colors duration-150 ${
                        active
                          ? 'text-white'
                          : 'text-white/60 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layout="position"
                          layoutId="sidebar-active-pill"
                          transition={
                            prefersReducedMotion ? { duration: 0.12 } : controlSpring
                          }
                          className="pointer-events-none absolute inset-0 rounded-xl bg-violet-600/25 border border-violet-400/35"
                        />
                      )}
                      <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center">
                        <Icon className="h-[17px] w-[17px] shrink-0" />
                      </span>
                      <motion.span
                        initial={false}
                        aria-hidden={sidebarCollapsed}
                        animate={{
                          opacity: sidebarCollapsed ? 0 : 1,
                          x: prefersReducedMotion ? 0 : sidebarCollapsed ? -6 : 0,
                        }}
                        transition={labelTransition}
                        className="relative z-10 min-w-0 truncate whitespace-nowrap"
                      >
                        {item.label}
                      </motion.span>
                    </button>
                  );
                })}
              </nav>

              {/* Playlists Section */}
              <div className="mt-5 pt-4 border-t border-white/[0.08]">
                <motion.div
                  initial={false}
                  aria-hidden={sidebarCollapsed}
                  animate={{
                    height: sidebarCollapsed ? 0 : 24,
                    marginBottom: sidebarCollapsed ? 0 : 8,
                    opacity: sidebarCollapsed ? 0 : 1,
                    x: prefersReducedMotion ? 0 : sidebarCollapsed ? -6 : 0,
                  }}
                  transition={{
                    opacity: labelTransition,
                    x: labelTransition,
                    height: widthTransition,
                    marginBottom: widthTransition,
                  }}
                  className="flex items-center justify-between overflow-hidden whitespace-nowrap px-2"
                >
                  <button
                    type="button"
                    tabIndex={sidebarCollapsed ? -1 : 0}
                    onClick={() => setRoute('playlists')}
                    className="whitespace-nowrap text-[11px] font-semibold tracking-wider text-white/60 hover:text-white transition-colors"
                  >
                    Playlists
                  </button>
                  <button
                    type="button"
                    tabIndex={sidebarCollapsed ? -1 : 0}
                    onClick={handleCreatePlaylist}
                    aria-label="Create New Playlist"
                    title="Create New Playlist"
                    className="shrink-0 rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white transition-colors duration-150"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </motion.div>

                <div className="space-y-1">
                  {playlists.slice(0, 4).map((pl) => {
                    const firstTrack = knownTracks[pl.trackIds[0]];
                    const thumbUrl = pl.imageUrl || firstTrack?.albumArtUrl;
                    const count = pl.totalTracks ?? pl.trackIds.length;
                    const isActivePl =
                      route === 'playlists' && selectedPlaylistId === pl.id;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => handleOpenPlaylist(pl.id)}
                        aria-label={sidebarCollapsed ? pl.name : undefined}
                        onMouseEnter={(e) => showTooltip(pl.name, e.currentTarget)}
                        onMouseLeave={hideTooltip}
                        onFocus={(e) => showTooltip(pl.name, e.currentTarget)}
                        onBlur={hideTooltip}
                        className={`flex w-full items-center gap-2.5 overflow-hidden rounded-xl px-2 py-1.5 text-left transition-colors duration-150 ${
                          isActivePl ? 'bg-white/[0.08] text-white' : 'hover:bg-white/[0.05]'
                        }`}
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={pl.name}
                            className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/12 shrink-0"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 shrink-0">
                            <ListMusic className="h-4 w-4 text-white/50" />
                          </div>
                        )}
                        <motion.div
                          initial={false}
                          aria-hidden={sidebarCollapsed}
                          animate={{
                            opacity: sidebarCollapsed ? 0 : 1,
                            x: prefersReducedMotion ? 0 : sidebarCollapsed ? -6 : 0,
                          }}
                          transition={labelTransition}
                          className="min-w-0 whitespace-nowrap"
                        >
                          <div className="truncate whitespace-nowrap text-xs font-medium text-white/85">
                            {pl.name}
                          </div>
                          <div className="whitespace-nowrap text-[10px] text-white/45">
                            {count} {count === 1 ? 'track' : 'tracks'}
                          </div>
                        </motion.div>
                      </button>
                    );
                  })}

                  {playlists.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setRoute('playlists')}
                      aria-label={
                        sidebarCollapsed
                          ? `View all playlists (+${playlists.length - 4})`
                          : undefined
                      }
                      onMouseEnter={(e) =>
                        showTooltip(
                          `View all playlists (+${playlists.length - 4})`,
                          e.currentTarget
                        )
                      }
                      onMouseLeave={hideTooltip}
                      onFocus={(e) =>
                        showTooltip(
                          `View all playlists (+${playlists.length - 4})`,
                          e.currentTarget
                        )
                      }
                      onBlur={hideTooltip}
                      className="mt-1 flex w-full items-center gap-2.5 overflow-hidden rounded-xl px-2 py-1.5 text-[11px] font-medium text-white/55 hover:bg-white/[0.06] hover:text-white transition-colors"
                    >
                      <span className="flex h-7 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[10px] font-semibold text-white/60 tabular-nums">
                        +{playlists.length - 4}
                      </span>
                      <motion.span
                        initial={false}
                        aria-hidden={sidebarCollapsed}
                        animate={{
                          opacity: sidebarCollapsed ? 0 : 1,
                          x: prefersReducedMotion ? 0 : sidebarCollapsed ? -6 : 0,
                        }}
                        transition={labelTransition}
                        className="truncate whitespace-nowrap"
                      >
                        View all
                      </motion.span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Provider Status + Settings Button (Zero Jump, Fixed Axis) */}
            <div className="relative z-10 shrink-0 pt-3 border-t border-white/[0.06]">
              <motion.div
                initial={false}
                animate={{
                  height: sidebarCollapsed ? (hasYtWindowButton ? 136 : 88) : 40,
                }}
                transition={widthTransition}
                className="relative mx-1"
              >
                <motion.button
                  type="button"
                  initial={false}
                  animate={{
                    right: sidebarCollapsed ? 0 : hasYtWindowButton ? 96 : 48,
                  }}
                  transition={widthTransition}
                  onClick={() => setRoute('connect')}
                  aria-label={sidebarCollapsed ? statusLabel : undefined}
                  title={sidebarCollapsed ? undefined : statusLabel}
                  onMouseEnter={(e) => showTooltip(statusLabel, e.currentTarget)}
                  onMouseLeave={hideTooltip}
                  onFocus={(e) => showTooltip(statusLabel, e.currentTarget)}
                  onBlur={hideTooltip}
                  className={`absolute top-0 left-0 flex h-10 items-center overflow-hidden rounded-full border transition-colors duration-150 ${
                    route === 'connect'
                      ? 'border-violet-400/40 bg-violet-600/20'
                      : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.09]'
                  }`}
                >
                  <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full shrink-0 ${
                        hasYtWindowButton
                          ? 'bg-[#FF0033]/20 text-[#FF0033]'
                          : connectionStatus.connected
                            ? 'bg-[#1DB954]/20 text-[#1DB954]'
                            : 'bg-white/10 text-white/50'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          hasYtWindowButton
                            ? 'bg-[#FF0033]'
                            : connectionStatus.connected
                              ? 'bg-[#1DB954]'
                              : 'bg-white/45'
                        }`}
                      />
                    </span>
                  </span>
                  <motion.span
                    initial={false}
                    aria-hidden={sidebarCollapsed}
                    animate={{
                      opacity: sidebarCollapsed ? 0 : 1,
                      x: prefersReducedMotion ? 0 : sidebarCollapsed ? -6 : 0,
                    }}
                    transition={labelTransition}
                    className="min-w-0 pr-3 truncate whitespace-nowrap text-[11px] font-medium text-white/90"
                  >
                    {statusLabel}
                  </motion.span>
                </motion.button>

                {hasYtWindowButton && (
                  <motion.div
                    initial={false}
                    animate={{
                      right: sidebarCollapsed ? 0 : 48,
                      y: sidebarCollapsed ? 48 : 0,
                    }}
                    transition={widthTransition}
                    onMouseEnter={(e) =>
                      showTooltip('Open YouTube Music Window', e.currentTarget)
                    }
                    onMouseLeave={hideTooltip}
                    onFocus={(e) =>
                      showTooltip('Open YouTube Music Window', e.currentTarget)
                    }
                    onBlur={hideTooltip}
                    className="absolute top-0 h-10 w-10"
                  >
                    <GlassButton
                      size="md"
                      material="tinted"
                      aria-label="Open YouTube Music Window"
                      title={sidebarCollapsed ? undefined : 'Open YouTube Music Window'}
                      onClick={() => {
                        const api = getElectronAPI();
                        if (api) void api.ytmusic.openPlayer();
                      }}
                      className="w-10 !px-0 bg-rose-500/15 border-rose-400/30 text-rose-300 hover:text-white"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </GlassButton>
                  </motion.div>
                )}

                <motion.div
                  initial={false}
                  animate={{
                    y: sidebarCollapsed ? (hasYtWindowButton ? 96 : 48) : 0,
                  }}
                  transition={widthTransition}
                  onMouseEnter={(e) =>
                    showTooltip(
                      route === 'settings' ? 'Close Settings' : 'Settings',
                      e.currentTarget
                    )
                  }
                  onMouseLeave={hideTooltip}
                  onFocus={(e) =>
                    showTooltip(
                      route === 'settings' ? 'Close Settings' : 'Settings',
                      e.currentTarget
                    )
                  }
                  onBlur={hideTooltip}
                  className="absolute top-0 right-0 h-10 w-10"
                >
                  <GlassButton
                    size="md"
                    material="tinted"
                    aria-label="Settings"
                    title={
                      sidebarCollapsed
                        ? undefined
                        : route === 'settings'
                          ? 'Close Settings'
                          : 'Settings'
                    }
                    onClick={() =>
                      setRoute(route === 'settings' ? lastNonSettingsRoute : 'settings')
                    }
                    className={`w-10 !px-0 ${
                      route === 'settings'
                        ? 'bg-violet-600 border-violet-400/50 text-white'
                        : 'bg-white/[0.06] border-white/10 text-white/80 hover:text-white'
                    }`}
                  >
                    <Settings />
                  </GlassButton>
                </motion.div>
              </motion.div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {tooltip && sidebarCollapsed && !hidden && (
              <motion.div
                key="sidebar-tooltip"
                initial={{ opacity: 0, x: prefersReducedMotion ? 0 : -4 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -4 }}
                transition={{
                  duration: prefersReducedMotion ? 0.12 : 0.16,
                  ease: MOTION_EASE_OUT,
                }}
                className="pointer-events-none fixed z-[100] -translate-y-1/2 whitespace-nowrap rounded-lg glass-pill px-2.5 py-1 text-[11px] font-medium text-white shadow-xl"
                style={{ left: tooltip.x, top: tooltip.y }}
              >
                {tooltip.label}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
