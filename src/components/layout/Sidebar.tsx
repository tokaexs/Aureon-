import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  Disc3,
  History,
  Home,
  Layers,
  MicVocal,
  Plus,
  Settings,
} from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass';
import { DEMO_TRACKS } from '@/services/mockSpotify';
import { useSonoraStore } from '@/store/useSonoraStore';
import { ScreenRoute } from '@/types/sonora';

const PRIMARY_NAV: Array<{
  id: ScreenRoute;
  label: string;
  icon: typeof Home;
  forceMode?: 'lyrics';
}> = [
  { id: 'welcome', label: 'Home', icon: Home },
  { id: 'now-playing', label: 'Now Playing', icon: Disc3 },
  { id: 'visualizers', label: 'Visualizers', icon: Layers },
  { id: 'lyrics', label: 'Lyrics', icon: MicVocal, forceMode: 'lyrics' },
  { id: 'recently-played', label: 'Recently Played', icon: Clock },
  { id: 'recently-played', label: 'Listening History', icon: History },
];

const SIDEBAR_PLAYLISTS = [
  { id: 'pl-1', name: 'Late Night Vibes', count: '42 tracks', art: DEMO_TRACKS[0].albumArtUrl, idx: 0 },
  { id: 'pl-2', name: 'Focus Flow', count: '36 tracks', art: DEMO_TRACKS[2].albumArtUrl, idx: 2 },
  { id: 'pl-3', name: 'Road Trip', count: '58 tracks', art: DEMO_TRACKS[1].albumArtUrl, idx: 1 },
];

export function Sidebar() {
  const route = useSonoraStore((s) => s.route);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const isDemoMode = useSonoraStore((s) => s.isDemoMode);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const hideControlsInFullscreen = useSonoraStore((s) => s.settings.hideControlsInFullscreen);

  const hidden =
    route === 'welcome' ||
    (windowState.isFullScreen && hideControlsInFullscreen && !hudVisible);

  const isMac = windowState.platform === 'darwin';

  const handlePlaylistClick = (trackIdx: number) => {
    if (isDemoMode || !connectionStatus.connected) {
      useSonoraStore.setState({ demoTrackIndex: trackIdx, demoProgressMs: 0, demoIsPlaying: true });
      enterDemoMode();
    } else {
      setRoute('recently-played');
    }
  };

  return (
    <AnimatePresence>
      {!hidden && (
        <motion.aside
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex h-full w-[228px] shrink-0 flex-col justify-between rounded-[26px] sonora-glass-panel px-4 py-4 overflow-hidden will-change-[transform,opacity]"
        >
          {/* Subtle bottom-left violet glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full blur-3xl opacity-40"
            style={{
              background: 'radial-gradient(circle, var(--sonora-primary), transparent 70%)',
            }}
          />

          <div className="flex flex-col min-h-0 overflow-y-auto no-scrollbar">
            {/* Traffic light spacer + Centered SONORA Wave Logo + Tagline */}
            <div
              className={`app-drag-region px-1 pb-5 text-center ${
                isMac && !windowState.isFullScreen ? 'pt-7' : 'pt-2'
              }`}
            >
              <div className="flex flex-col items-center gap-1.5">
                <svg viewBox="0 0 48 24" className="h-6 w-12" fill="none">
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
                <span className="font-display text-base font-bold tracking-[0.34em] text-white">
                  SONORA
                </span>
              </div>
              <p className="mt-1 text-[8px] font-medium tracking-[0.18em] uppercase text-white/45">
                YOUR MUSIC. YOUR VISUAL UNIVERSE.
              </p>
            </div>

            {/* Navigation Links */}
            <nav className="space-y-0.5">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const active =
                  item.label === 'Listening History'
                    ? false
                    : route === item.id;

                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      if (item.forceMode) setVisualizer(item.forceMode);
                      setRoute(item.id);
                    }}
                    className={`relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-colors duration-200 ${
                      active ? 'text-white' : 'text-white/55 hover:text-white/90 hover:bg-white/[0.04]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }}
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-electric/40 via-indigo-deep/25 to-transparent border border-violet-glow/45 shadow-[0_0_24px_var(--sonora-glow)]"
                      />
                    )}
                    <Icon className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Playlists Section */}
            <div className="mt-5 pt-4 border-t border-white/[0.08]">
              <div className="flex items-center justify-between px-2 mb-2.5">
                <span className="text-[11px] font-semibold tracking-wider text-white/55">
                  Playlists
                </span>
                <button
                  type="button"
                  onClick={() => setRoute('recently-played')}
                  title="Browse Tracks"
                  className="text-white/45 hover:text-white transition-colors duration-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                {SIDEBAR_PLAYLISTS.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => handlePlaylistClick(pl.idx)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-white/[0.05] active:scale-[0.985] transition-[background-color,transform] duration-200"
                  >
                    <img
                      src={pl.art}
                      alt={pl.name}
                      className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-white/85">{pl.name}</div>
                      <div className="text-[10px] text-white/40">{pl.count}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Spotify Status + Liquid Glass Settings Button (40px row, gap-2) */}
          <div className="relative z-10 flex items-center gap-2 pt-3">
            <button
              type="button"
              onClick={() => setRoute('connect')}
              className="flex h-10 flex-1 min-w-0 items-center justify-between rounded-full border border-white/10 bg-white/[0.05] px-3.5 text-left hover:bg-white/[0.09] transition-colors duration-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full shrink-0 ${
                    connectionStatus.connected
                      ? 'bg-[#1DB954]/20 text-[#1DB954]'
                      : isDemoMode
                        ? 'bg-violet-electric/25 text-violet-glow'
                        : 'bg-white/10 text-white/50'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      connectionStatus.connected
                        ? 'bg-[#1DB954]'
                        : isDemoMode
                          ? 'bg-violet-glow'
                          : 'bg-white/40'
                    }`}
                  />
                </span>
                <span className="truncate text-[11px] font-medium text-white/85">
                  {connectionStatus.connected
                    ? 'Spotify'
                    : isDemoMode
                      ? 'Demo Mode'
                      : 'Connect'}
                </span>
              </div>
              <span
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  connectionStatus.connected ? 'bg-[#1DB954] shadow-[0_0_8px_#1DB954]' : 'bg-white/25'
                }`}
              />
            </button>

            <GlassButton
              size="md"
              material="tinted"
              aria-label="Settings"
              onClick={() => setRoute('settings')}
              className={`w-10 !px-0 ${
                route === 'settings'
                  ? 'bg-violet-600 text-white'
                  : 'bg-neutral-900 text-white'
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
