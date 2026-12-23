import { AnimatePresence, motion } from 'framer-motion';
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
import { getElectronAPI } from '@/services/electronBridge';
import { selectShouldHideFullscreenHud, useCleflyricStore } from '@/store/useCleflyricStore';
import { ScreenRoute } from '@/types/cleflyric';
import { controlSpring, drawerTransition } from '@/utils/motion';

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
  const shouldHideFullscreenHud = useCleflyricStore(selectShouldHideFullscreenHud);

  const connected = connectionStatus.connected || ytMusicStatus.connected;
  const hidden =
    (route === 'welcome' && !connected) ||
    shouldHideFullscreenHud;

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
          transition={drawerTransition}
          className={`relative flex h-full shrink-0 flex-col justify-between rounded-[24px] cleflyric-glass-panel py-4 overflow-hidden will-change-[transform,opacity] ${
            sidebarCollapsed ? 'w-[72px] px-2.5' : 'w-[200px] xl:w-[228px] px-3.5 xl:px-4'
          }`}
        >
          <div className="flex flex-col min-h-0 overflow-y-auto no-scrollbar">
            {/* Traffic light spacer + Centered CLEFLYRIC Wave Logo + Collapse Toggle */}
            <div
              className={`app-drag-region px-1 pb-4 ${
                isMac && !windowState.isFullScreen ? 'pt-7' : 'pt-1'
              }`}
            >
              <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
                <div className="flex items-center gap-2 min-w-0">
                  <CleflyricLogo className="h-6 w-6 shrink-0" />
                  {!sidebarCollapsed && (
                    <span className="font-display text-sm font-bold tracking-[0.2em] text-white">
                      CLEFLYRIC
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
                        transition={controlSpring}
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
                {playlists.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setRoute('playlists')}
                    title={sidebarCollapsed ? `View all playlists (+${playlists.length - 4})` : undefined}
                    className={`mt-1 flex w-full items-center rounded-xl py-1.5 text-[11px] font-medium text-white/55 hover:bg-white/[0.06] hover:text-white transition-colors ${
                      sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                    }`}
                  >
                    {sidebarCollapsed ? (
                      <span>+{playlists.length - 4}</span>
                    ) : (
                      <>
                        <span>View all</span>
                        <span className="text-white/40 tabular-nums">+{playlists.length - 4}</span>
                      </>
                    )}
                  </button>
                )}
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
