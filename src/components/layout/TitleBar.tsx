import { Maximize2, Minimize2, Minus, Square, X } from 'lucide-react';
import { CleflyricLogo } from '@/components/ui/CleflyricLogo';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';

export function TitleBar() {
  const windowState = useCleflyricStore((s) => s.windowState);
  const hudVisible = useCleflyricStore((s) => s.hudVisible);
  const connectionStatus = useCleflyricStore((s) => s.connectionStatus);
  const ytMusicStatus = useCleflyricStore((s) => s.ytMusicStatus);
  const api = getElectronAPI();

  const isMac = windowState.platform === 'darwin';
  const hideInFullscreen = windowState.isFullScreen && !hudVisible;

  return (
    <header
      className={`app-drag-region fixed top-0 left-0 right-0 z-50 h-11 flex items-center justify-between px-4 transition-opacity duration-500 ${
        hideInFullscreen ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className={`flex items-center gap-3 ${isMac && !windowState.isFullScreen ? 'pl-16' : ''}`}>
        <div className="flex items-center gap-2">
          <CleflyricLogo className="h-4 w-4 shrink-0" />
          <span className="font-display text-xs font-bold tracking-[0.35em] text-white/80">
            CLEFLYRIC
          </span>
        </div>
        {connectionStatus.connected && (
          <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Spotify Live
          </span>
        )}
        {!connectionStatus.connected && ytMusicStatus.connected && (
          <span className="flex items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-400/10 px-2.5 py-0.5 text-[10px] font-medium text-rose-200">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
            YouTube Music Live
          </span>
        )}
      </div>

      <div className="app-no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => api?.window.setFullScreen(!windowState.isFullScreen)}
          title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
          className="rounded-lg p-1.5 text-white/55 hover:bg-white/10 hover:text-white transition"
        >
          {windowState.isFullScreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>

        {!isMac && (
          <>
            <button
              type="button"
              onClick={() => api?.window.minimize()}
              title="Minimize"
              className="rounded-lg p-1.5 text-white/55 hover:bg-white/10 hover:text-white transition"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => api?.window.maximizeToggle()}
              title="Maximize"
              className="rounded-lg p-1.5 text-white/55 hover:bg-white/10 hover:text-white transition"
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => api?.window.close()}
              title="Close"
              className="rounded-lg p-1.5 text-white/55 hover:bg-rose-500/80 hover:text-white transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
