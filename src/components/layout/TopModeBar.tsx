import {
  Bell,
  Box,
  Leaf,
  Maximize2,
  Minimize2,
  Minus,
  Quote,
  Square,
  Star,
  X,
  Zap,
} from 'lucide-react';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
} from '@/components/liquid-glass';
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

  return (
    <header
      className={`app-drag-region relative z-40 flex h-16 w-full shrink-0 items-center justify-between gap-4 px-6 transition-[opacity,transform] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        hideInFullscreen
          ? '-translate-y-3 opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="hidden md:block w-24 shrink-0" />

      {/* Centered Liquid Glass Visualizer Mode Switcher */}
      {showModePills ? (
        <div className="app-no-drag min-w-0 max-w-full overflow-x-auto no-scrollbar">
          <GlassTabs
            aria-label="Visualizer mode"
            size="md"
            value={visualizer}
            onValueChange={(next) => {
              const mode = next as VisualizerMode;
              setVisualizer(mode);
              if (route !== 'now-playing') setRoute('now-playing');
            }}
            highlightClassName="bg-violet-500/85"
            options={MODE_OPTIONS}
          />
        </div>
      ) : (
        <div />
      )}

      {/* Top-right Notification & Window Controls */}
      <div className="app-no-drag flex items-center gap-2">
        <GlassButtonGroup
          aria-label="Window controls"
          size="sm"
          material="tinted"
          className="bg-neutral-900/90 text-white"
        >
          <GlassButtonGroupItem
            aria-label="Listening Activity"
            onClick={() => setRoute('recently-played')}
            className="px-0"
          >
            <Bell />
          </GlassButtonGroupItem>
          <GlassButtonGroupItem
            aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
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
                onClick={() => api?.window.minimize()}
                className="px-0"
              >
                <Minus />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="Toggle maximize window"
                onClick={() => api?.window.maximizeToggle()}
                className="px-0"
              >
                <Square />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="Close window"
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
