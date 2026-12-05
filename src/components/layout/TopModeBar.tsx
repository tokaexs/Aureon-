import { useState } from 'react';
import {
  Box,
  Clock,
  Disc3,
  Home,
  Layers,
  Leaf,
  ListMusic,
  ListOrdered,
  Maximize2,
  Menu,
  MicVocal,
  Minimize2,
  Minus,
  PictureInPicture2,
  Quote,
  Search,
  Settings,
  Square,
  Star,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { toggleAppFullscreen } from '@/hooks/useKeyboardShortcuts';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { ScreenRoute, VisualizerMode } from '@/types/sonora';

const MODE_OPTIONS: Array<{ value: VisualizerMode; label: string; icon: React.ReactNode }> = [
  { value: 'ambient', label: 'Ambient', icon: <Leaf /> },
  { value: 'party', label: 'Party', icon: <Zap /> },
  { value: 'lyrics', label: 'Lyrics', icon: <Quote /> },
  { value: 'star', label: 'Star', icon: <Star /> },
  { value: 'universe', label: '3D Universe', icon: <Box /> },
];

const MOBILE_NAV_ITEMS: Array<{ id: ScreenRoute; label: string; icon: typeof Home }> = [
  { id: 'welcome', label: 'Home', icon: Home },
  { id: 'now-playing', label: 'Now Playing', icon: Disc3 },
  { id: 'visualizers', label: 'Visualizers', icon: Layers },
  { id: 'lyrics', label: 'Lyrics', icon: MicVocal },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'recently-played', label: 'Recently Played', icon: Clock },
  { id: 'connect', label: 'Spotify', icon: Wifi },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function TopModeBar() {
  const route = useSonoraStore((s) => s.route);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const connected = useSonoraStore(
    (s) => s.connectionStatus.connected || s.ytMusicStatus.connected
  );
  const queueOpen = useSonoraStore((s) => s.queueOpen);
  const setQueueOpen = useSonoraStore((s) => s.setQueueOpen);
  const setSearchOpen = useSonoraStore((s) => s.setSearchOpen);
  const miniPlayer = useSonoraStore((s) => s.miniPlayer);
  const setMiniPlayer = useSonoraStore((s) => s.setMiniPlayer);
  const hideControlsInFullscreen = useSonoraStore((s) => s.settings.hideControlsInFullscreen);
  const api = getElectronAPI();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isMac = windowState.platform === 'darwin';
  const hideInFullscreen = windowState.isFullScreen && hideControlsInFullscreen && !hudVisible;
  const showModePills = route === 'now-playing';
  const isWelcome = route === 'welcome' && !connected;

  const handleModeChange = (next: string) => {
    const mode = next as VisualizerMode;
    setVisualizer(mode);
    if (mode === 'lyrics') {
      setRoute('lyrics');
    } else if (route !== 'now-playing') {
      setRoute('now-playing');
    }
  };

  return (
    <header
      className={`app-drag-region z-40 flex w-full shrink-0 flex-col transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isWelcome ? 'absolute top-0 left-0 right-0' : 'relative'
      } ${
        hideInFullscreen
          ? '-translate-y-3 opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="flex h-14 sm:h-16 w-full items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left Slot: Narrow-Viewport Navigation Drawer Button */}
        <div className="app-no-drag flex items-center gap-2 min-w-0 shrink-0">
          {!isWelcome && (
            <div className="relative md:hidden">
              <button
                type="button"
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/[0.12] transition-colors"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                <span>Menu</span>
              </button>

              {mobileMenuOpen && (
                <div className="absolute left-0 top-11 z-50 w-52 rounded-2xl border border-white/12 bg-[#12121d]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                  {MOBILE_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = route === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setRoute(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-violet-600/30 text-white'
                            : 'text-white/70 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center Slot (Desktop md+): Visualizer Mode Switcher on Now Playing */}
        <div className="app-no-drag hidden md:flex justify-center min-w-0">
          {showModePills && (
            <GlassTabs
              aria-label="Visualizer mode"
              size="md"
              value={visualizer}
              onValueChange={handleModeChange}
              highlightClassName="bg-violet-600"
              options={MODE_OPTIONS}
            />
          )}
        </div>

        {/* Right Slot: History Shortcut, Fullscreen, and Electron Window Chrome */}
        <div className="app-no-drag flex items-center justify-end gap-2 shrink-0">
          <GlassButtonGroup
            aria-label="Window controls"
            size="sm"
            material="tinted"
            className="bg-neutral-900/90 text-white"
          >
            {!isWelcome && (
              <>
                <GlassButtonGroupItem
                  aria-label="Global Search"
                  title="Search (Ctrl+K or /)"
                  onClick={() => setSearchOpen(true)}
                  className="px-0"
                >
                  <Search />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Up Next Queue"
                  title="Queue (Q)"
                  onClick={() => setQueueOpen(!queueOpen)}
                  className={`px-0 ${queueOpen ? 'text-violet-glow' : ''}`}
                >
                  <ListOrdered />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Toggle Mini Player"
                  title={miniPlayer ? 'Exit Mini Player' : 'Mini Player'}
                  onClick={() => setMiniPlayer(!miniPlayer)}
                  className={`px-0 ${miniPlayer ? 'text-violet-glow' : ''}`}
                >
                  <PictureInPicture2 />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Recently Played"
                  title="Recently Played"
                  onClick={() => setRoute('recently-played')}
                  className={`px-0 ${route === 'recently-played' ? 'text-violet-glow' : ''}`}
                >
                  <Clock />
                </GlassButtonGroupItem>
              </>
            )}
            <GlassButtonGroupItem
              aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
              onClick={() => void toggleAppFullscreen()}
              className="px-0"
            >
              {windowState.isFullScreen ? <Minimize2 /> : <Maximize2 />}
            </GlassButtonGroupItem>

            {api && !isMac && (
              <>
                <GlassButtonGroupSeparator />
                <GlassButtonGroupItem
                  aria-label="Minimize window"
                  title="Minimize"
                  onClick={() => void api.window.minimize()}
                  className="px-0"
                >
                  <Minus />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Toggle maximize window"
                  title={windowState.isMaximized ? 'Restore' : 'Maximize'}
                  onClick={() => void api.window.maximizeToggle()}
                  className="px-0"
                >
                  <Square />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Close window"
                  title="Close"
                  onClick={() => void api.window.close()}
                  className="px-0 hover:text-rose-300"
                >
                  <X />
                </GlassButtonGroupItem>
              </>
            )}
          </GlassButtonGroup>
        </div>
      </div>

      {/* Mobile (< md) Visualizer Mode Row — Clean non-overlapping row */}
      {showModePills && (
        <div className="app-no-drag flex md:hidden justify-start sm:justify-center px-4 pb-2 overflow-x-auto no-scrollbar">
          <div className="shrink-0">
            <GlassTabs
              aria-label="Visualizer mode mobile"
              size="sm"
              value={visualizer}
              onValueChange={handleModeChange}
              highlightClassName="bg-violet-600"
              options={MODE_OPTIONS}
            />
          </div>
        </div>
      )}
    </header>
  );
}
