import {
  Bell,
  Box,
  Clock,
  Disc3,
  Layers,
  Leaf,
  Maximize2,
  Minimize2,
  Minus,
  Quote,
  Settings,
  Square,
  Star,
  X,
  Zap,
} from 'lucide-react';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { VisualizerMode } from '@/types/sonora';

const MODE_OPTIONS: Array<{ value: VisualizerMode; label: string; icon: React.ReactNode }> = [
  { value: 'ambient', label: 'Ambient', icon: <Leaf /> },
  { value: 'party', label: 'Party', icon: <Zap /> },
  { value: 'lyrics', label: 'Lyrics', icon: <Quote /> },
  { value: 'star', label: 'Star', icon: <Star /> },
  { value: 'universe', label: '3D Universe', icon: <Box /> },
];

export function TopModeBar() {
  const route = useSonoraStore((s) => s.route);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const hideControlsInFullscreen = useSonoraStore((s) => s.settings.hideControlsInFullscreen);
  const api = getElectronAPI();

  const isMac = windowState.platform === 'darwin';
  const hideInFullscreen = windowState.isFullScreen && hideControlsInFullscreen && !hudVisible;
  const showModePills = route === 'now-playing' || route === 'lyrics';
  const isWelcome = route === 'welcome';

  return (
    <header
      className={`app-drag-region z-40 grid h-16 w-full shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 sm:px-6 transition-[opacity,transform] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isWelcome ? 'absolute top-0 left-0 right-0' : 'relative'
      } ${
        hideInFullscreen
          ? '-translate-y-3 opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}
    >
      {/* Left Slot: Compact Nav for Narrow (< md) Viewports */}
      <div className="app-no-drag flex items-center justify-start min-w-0">
        {!isWelcome && (
          <div className="flex md:hidden items-center gap-1">
            <GlassButtonGroup
              aria-label="Quick navigation"
              size="sm"
              material="tinted"
              className="bg-neutral-900/90 text-white"
            >
              <GlassButtonGroupItem
                aria-label="Now Playing"
                title="Now Playing"
                onClick={() => setRoute('now-playing')}
                className={`px-0 ${route === 'now-playing' || route === 'lyrics' ? 'text-violet-glow' : ''}`}
              >
                <Disc3 />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="Visualizers"
                title="Visualizers"
                onClick={() => setRoute('visualizers')}
                className={`px-0 ${route === 'visualizers' ? 'text-violet-glow' : ''}`}
              >
                <Layers />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="Recently Played"
                title="Recently Played"
                onClick={() => setRoute('recently-played')}
                className={`px-0 ${route === 'recently-played' ? 'text-violet-glow' : ''}`}
              >
                <Clock />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="Settings"
                title="Settings"
                onClick={() => setRoute('settings')}
                className={`px-0 ${route === 'settings' ? 'text-violet-glow' : ''}`}
              >
                <Settings />
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>
        )}
      </div>

      {/* Centered Liquid Glass Visualizer Mode Switcher */}
      <div className="app-no-drag flex justify-center min-w-0 max-w-full overflow-x-auto no-scrollbar">
        {showModePills && (
          <GlassTabs
            aria-label="Visualizer mode"
            size="md"
            value={visualizer}
            onValueChange={(next) => {
              const mode = next as VisualizerMode;
              setVisualizer(mode);
              if (mode === 'lyrics') {
                if (route !== 'lyrics') setRoute('lyrics');
              } else if (route !== 'now-playing') {
                setRoute('now-playing');
              }
            }}
            highlightClassName="bg-violet-500/85"
            options={MODE_OPTIONS}
          />
        )}
      </div>

      {/* Top-right Notification & Window Controls */}
      <div className="app-no-drag flex items-center justify-end gap-2 shrink-0">
        <GlassButtonGroup
          aria-label="Window controls"
          size="sm"
          material="tinted"
          className="bg-neutral-900/90 text-white"
        >
          <GlassButtonGroupItem
            aria-label="Listening Activity"
            title="Recently Played"
            onClick={() => setRoute('recently-played')}
            className="px-0"
          >
            <Bell />
          </GlassButtonGroupItem>
          <GlassButtonGroupItem
            aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
            onClick={() => api?.window.setFullScreen(!windowState.isFullScreen)}
            className="px-0"
          >
            {windowState.isFullScreen ? <Minimize2 /> : <Maximize2 />}
          </GlassButtonGroupItem>

          {!isMac && (
            <>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem
                aria-label="Minimize window"
                title="Minimize"
                onClick={() => api?.window.minimize()}
                className="px-0"
              >
                <Minus />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="Toggle maximize window"
                title={windowState.isMaximized ? 'Restore' : 'Maximize'}
                onClick={() => api?.window.maximizeToggle()}
                className="px-0"
              >
                <Square />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="Close window"
                title="Close"
                onClick={() => api?.window.close()}
                className="px-0 hover:text-rose-300"
              >
                <X />
              </GlassButtonGroupItem>
            </>
          )}
        </GlassButtonGroup>
      </div>
    </header>
  );
}
