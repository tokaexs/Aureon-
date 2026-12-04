import { useEffect } from 'react';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';

export function useKeyboardShortcuts(onPlaybackAction: (action: 'play' | 'pause' | 'next' | 'previous') => void) {
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const setWindowState = useSonoraStore((s) => s.setWindowState);
  const playback = useSonoraStore((s) => s.playback);
  const windowState = useSonoraStore((s) => s.windowState);

  useEffect(() => {
    const api = getElectronAPI();
    if (!api) return;

    void api.window.getState().then(setWindowState);
    const unsubState = api.window.onStateChange(setWindowState);
    const unsubShortcut = api.window.onShortcutAction((action) => {
      switch (action) {
        case 'viz-ambient':
          setVisualizer('ambient');
          setRoute('now-playing');
          break;
        case 'viz-party':
          setVisualizer('party');
          setRoute('now-playing');
          break;
        case 'viz-lyrics':
          setVisualizer('lyrics');
          setRoute('now-playing');
          break;
        case 'viz-universe':
          setVisualizer('universe');
          setRoute('now-playing');
          break;
        case 'open-settings':
          setRoute('settings');
          break;
        case 'toggle-play':
          onPlaybackAction(playback.isPlaying ? 'pause' : 'play');
          break;
        case 'next-track':
          onPlaybackAction('next');
          break;
        case 'prev-track':
          onPlaybackAction('previous');
          break;
      }
    });

    return () => {
      unsubState();
      unsubShortcut();
    };
  }, [onPlaybackAction, playback.isPlaying, setRoute, setVisualizer, setWindowState]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        const api = getElectronAPI();
        if (api) {
          void api.window.setFullScreen(!windowState.isFullScreen);
        }
      } else if (e.key === '1') {
        setVisualizer('ambient');
      } else if (e.key === '2') {
        setVisualizer('party');
      } else if (e.key === '3') {
        setVisualizer('lyrics');
      } else if (e.key === '4') {
        setVisualizer('universe');
      } else if (e.key === ' ') {
        e.preventDefault();
        onPlaybackAction(playback.isPlaying ? 'pause' : 'play');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onPlaybackAction, playback.isPlaying, setVisualizer, windowState.isFullScreen]);
}
