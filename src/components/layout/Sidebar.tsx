import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  Disc3,
  ExternalLink,
  Home,
  Layers,
  ListMusic,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
} from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { ScreenRoute } from '@/types/sonora';

const PRIMARY_NAV: Array<{
  id: ScreenRoute;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'welcome', label: 'Home', icon: Home },
  { id: 'now-playing', label: 'Now Playing', icon: Disc3 },
  { id: 'visualizers', label: 'Visualizers', icon: Layers },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'recently-played', label: 'Recently Played', icon: Clock },
];

export function Sidebar() {
  const route = useSonoraStore((s) => s.route);
  const lastNonSettingsRoute = useSonoraStore((s) => s.lastNonSettingsRoute);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const playlists = useSonoraStore((s) => s.playlists);
  const knownTracks = useSonoraStore((s) => s.knownTracks);
  const selectedPlaylistId = useSonoraStore((s) => s.selectedPlaylistId);
  const setSelectedPlaylistId = useSonoraStore((s) => s.setSelectedPlaylistId);
  const setOpenCreatePlaylist = useSonoraStore((s) => s.setOpenCreatePlaylist);
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const ytMusicStatus = useSonoraStore((s) => s.ytMusicStatus);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const sidebarCollapsed = useSonoraStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useSonoraStore((s) => s.toggleSidebarCollapsed);
  const hideControlsInFullscreen = useSonoraStore((s) => s.settings.hideControlsInFullscreen);

  const connected = connectionStatus.connected || ytMusicStatus.connected;
  const hidden =
    (route === 'welcome' && !connected) ||
    (windowState.isFullScreen && hideControlsInFullscreen && !hudVisible);

  const isMac = windowState.platform === 'darwin';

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
    <AnimatePresence>
      {!hidden && (
        <motion.aside
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className={`relative flex h-full shrink-0 flex-col justify-between rounded-[24px] sonora-glass-panel py-4 overflow-hidden transition-[width,padding] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[transform,opacity] ${
            sidebarCollapsed ? 'w-[72px] px-2.5' : 'w-[200px] xl:w-[228px] px-3.5 xl:px-4'
          }`}
        >
          <div className="flex flex-col min-h-0 overflow-y-auto no-scrollbar">
            {/* Traffic light spacer + Centered SONORA Wave Logo + Collapse Toggle */}
            <div
              className={`app-drag-region px-1 pb-4 ${
                isMac && !windowState.isFullScreen ? 'pt-7' : 'pt-1'
              }`}
            >
              <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
                <div className="flex items-center gap-1.5 min-w-0">
                  <svg viewBox="0 0 48 24" className="h-5 w-8 shrink-0" fill="none" aria-hidden="true">
                    <defs>
                      <linearGradient id="sonoraWave" x1="0" y1="0" x2="48" y2="24" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#38BDF8" />
                        <stop offset="50%" stopColor="#A78BFA" />
                        <stop offset="100%" stopColor="#EC4899" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M3 16C9 16 12 4 18 4C24 4 25 20 31 20C37 20 40 7 45 7"
                      stroke="url(#sonoraWave)"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M3 12C8 12 11 19 17 19C23 19 25 6 31 6C37 6 40 15 45 15"
                      stroke="url(#sonoraWave)"
                      strokeWidth="1.4"
                      strokeOpacity="0.6"
                      strokeLinecap="round"
                    />
                  </svg>
                  {!sidebarCollapsed && (
                    <span className="font-display text-sm font-bold tracking-[0.2em] text-white">
                      AUREON
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  className="app-no-drag rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white transition-colors shrink-0"
                >
                  {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                </button>
              </div>
              {!sidebarCollapsed && (
                <p className="mt-1.5 text-[8px] font-medium tracking-[0.16em] uppercase text-white/40">
                  YOUR MUSIC. YOUR VISUAL UNIVERSE.
                </p>
              )}
            </div>

            {/* Navigation Links */}
            <nav aria-label="Main navigation" className="space-y-0.5">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRoute(item.id)}
                    aria-current={active ? 'page' : undefined}
                    title={sidebarCollapsed ? item.label : undefined}
                    className={`relative flex w-full items-center rounded-xl py-2.5 text-[13px] font-medium transition-colors duration-150 ${
                      sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
                    } ${
                      active
                        ? 'text-white'
                        : 'text-white/60 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        transition={{ type: 'spring', stiffness: 440, damping: 36, mass: 0.7 }}
                        className="absolute inset-0 rounded-xl bg-violet-600/25 border border-violet-400/35"
                      />
                    )}
                    <Icon className="relative z-10 h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="relative z-10 truncate">{item.label}</span>}
                  </button>
                );
              })}
            </nav>

            {/* Playlists Section */}
            <div className="mt-5 pt-4 border-t border-white/[0.08]">
              {!sidebarCollapsed && (
                <div className="flex items-center justify-between px-2 mb-2.5">
                  <button
                    type="button"
                    onClick={() => setRoute('playlists')}
                    className="text-[11px] font-semibold tracking-wider text-white/60 hover:text-white transition-colors"
                  >
                    Playlists
                  </button>
                  <button
                    type="button"
                    onClick={handleCreatePlaylist}
                    aria-label="Create New Playlist"
                    title="Create New Playlist"
                    className="rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white transition-colors duration-150"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="space-y-1">
                {playlists.slice(0, 4).map((pl) => {
                  const firstTrack = knownTracks[pl.trackIds[0]];
                  const thumbUrl = pl.imageUrl || firstTrack?.albumArtUrl;
                  const count = pl.totalTracks ?? pl.trackIds.length;
                  const isActivePl = route === 'playlists' && selectedPlaylistId === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      title={sidebarCollapsed ? pl.name : undefined}
                      onClick={() => handleOpenPlaylist(pl.id)}
                      className={`flex w-full items-center rounded-xl py-1.5 text-left transition-colors duration-150 ${
                        sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2'
                      } ${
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
                      {!sidebarCollapsed && (
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-white/85">{pl.name}</div>
                          <div className="text-[10px] text-white/45">
                            {count} {count === 1 ? 'track' : 'tracks'}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Provider Status + Settings Button */}
          <div className={`relative z-10 flex pt-3 border-t border-white/[0.06] ${sidebarCollapsed ? 'flex-col items-center gap-2' : 'items-center gap-2'}`}>
            <button
              type="button"
              onClick={() => setRoute('connect')}
              title={
                activeProvider === 'ytmusic' && ytMusicStatus.connected
                  ? 'YT Music'
                  : connectionStatus.connected
                    ? 'Spotify Live'
                    : 'Connect'
              }
              className={`flex h-10 items-center rounded-full border transition-colors duration-150 ${
                sidebarCollapsed ? 'w-10 justify-center px-0' : 'flex-1 min-w-0 gap-2 px-3 text-left'
              } ${
                route === 'connect'
                  ? 'border-violet-400/40 bg-violet-600/20'
                  : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.09]'
              }`}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full shrink-0 ${
                  activeProvider === 'ytmusic' && ytMusicStatus.connected
                    ? 'bg-[#FF0033]/20 text-[#FF0033]'
                    : connectionStatus.connected
                      ? 'bg-[#1DB954]/20 text-[#1DB954]'
                      : 'bg-white/10 text-white/50'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    activeProvider === 'ytmusic' && ytMusicStatus.connected
                      ? 'bg-[#FF0033]'
                      : connectionStatus.connected
                        ? 'bg-[#1DB954]'
                        : 'bg-white/45'
                  }`}
                />
              </span>
              {!sidebarCollapsed && (
                <span className="truncate text-[11px] font-medium text-white/90">
                  {activeProvider === 'ytmusic' && ytMusicStatus.connected
                    ? 'YT Music'
                    : connectionStatus.connected
                      ? 'Spotify Live'
                      : 'Connect'}
                </span>
              )}
            </button>

            {activeProvider === 'ytmusic' && ytMusicStatus.connected && (
              <GlassButton
                size="md"
                material="tinted"
                aria-label="Open YouTube Music Window"
                title="Open YouTube Music Window"
                onClick={() => {
                  const api = getElectronAPI();
                  if (api) void api.ytmusic.openPlayer();
                }}
                className="w-10 !px-0 bg-rose-500/15 border-rose-400/30 text-rose-300 hover:text-white"
              >
                <ExternalLink className="h-4 w-4" />
              </GlassButton>
            )}

            <GlassButton
              size="md"
              material="tinted"
              aria-label="Settings"
              title={route === 'settings' ? 'Close Settings' : 'Settings'}
              onClick={() => setRoute(route === 'settings' ? lastNonSettingsRoute : 'settings')}
              className={`w-10 !px-0 ${
                route === 'settings'
                  ? 'bg-violet-600 border-violet-400/50 text-white'
                  : 'bg-white/[0.06] border-white/10 text-white/80 hover:text-white'
              }`}
            >
              <Settings />
            </GlassButton>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
