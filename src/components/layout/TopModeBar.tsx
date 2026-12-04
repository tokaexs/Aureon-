import { motion } from 'framer-motion';
import {
  Bell,
  Box,
  Leaf,
  Maximize2,
  Minimize2,
  Minus,
  Quote,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { VisualizerMode } from '@/types/sonora';

const MODE_TABS: Array<{ id: VisualizerMode; label: string; icon: typeof Leaf }> = [
  { id: 'ambient', label: 'Ambient', icon: Leaf },
  { id: 'party', label: 'Party', icon: Zap },
  { id: 'lyrics', label: 'Lyrics', icon: Quote },
  { id: 'universe', label: '3D Universe', icon: Box },
];

export function TopModeBar() {
  const route = useSonoraStore((s) => s.route);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const windowState = useSonoraStore((s) => s.windowState);
  const hudVisible = useSonoraStore((s) => s.hudVisible);
  const settings = useSonoraStore((s) => s.settings);
  const api = getElectronAPI();

  const isMac = windowState.platform === 'darwin';
  const hideInFullscreen = windowState.isFullScreen && settings.hideControlsInFullscreen && !hudVisible;
  const showModePills = route === 'now-playing' || route === 'lyrics';

  return (
    <header
      className={`app-drag-region relative z-40 flex h-14 w-full shrink-0 items-center justify-between px-6 transition-opacity duration-500 ${
        hideInFullscreen ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="w-24" />

      {/* Centered Visualizer Mode Switcher */}
      {showModePills ? (
        <div className="app-no-drag flex items-center gap-1 rounded-full border border-white/10 bg-[#0b0a14]/75 p-1 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          {MODE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = visualizer === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setVisualizer(tab.id);
                  if (route !== 'now-playing') setRoute('now-playing');
                }}
                className={`relative flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                  active ? 'text-white' : 'text-white/55 hover:text-white/90'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="top-mode-pill"
                    transition={{ type: 'spring', stiffness: 340, damping: 28 }}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-violet-electric/35 to-indigo-deep/25 border border-violet-glow/45 shadow-[0_0_20px_var(--sonora-glow)]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div />
      )}

      {/* Top-right Notification & Window Controls */}
      <div className="app-no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setRoute('recently-played')}
          title="Listening Activity"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white transition"
        >
          <Bell className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => api?.window.setFullScreen(!windowState.isFullScreen)}
          title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white transition"
        >
          {windowState.isFullScreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>

        {!isMac && (
          <>
            <button
              type="button"
              onClick={() => api?.window.minimize()}
              title="Minimize"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white transition"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => api?.window.maximizeToggle()}
              title="Maximize"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white transition"
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => api?.window.close()}
              title="Close"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white/55 hover:bg-rose-500/80 hover:text-white transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
