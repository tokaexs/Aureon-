import { useEffect, useRef } from 'react';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';

export function useKeyboardShortcuts(onPlaybackAction: (action: 'play' | 'pause' | 'next' | 'previous') => void) {
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const setWindowState = useSonoraStore((s) => s.setWindowState);

  const onPlaybackActionRef = useRef(onPlaybackAction);
  onPlaybackActionRef.current = onPlaybackAction;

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
        case 'viz-star':
          setVisualizer('star');
          setRoute('now-playing');
          break;
        case 'open-settings':
          setRoute('settings');
          break;
        case 'toggle-play': {
          const isPlaying = useSonoraStore.getState().playback.isPlaying;
          onPlaybackActionRef.current(isPlaying ? 'pause' : 'play');
          break;
        }
        case 'next-track':
          onPlaybackActionRef.current('next');
          break;
        case 'prev-track':
          onPlaybackActionRef.current('previous');
          break;
      }
    });

    return () => {
      unsubState();
      unsubShortcut();
    };
  }, [setRoute, setVisualizer, setWindowState]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        const api = getElectronAPI();
        if (api) {
          const isFullScreen = useSonoraStore.getState().windowState.isFullScreen;
          void api.window.setFullScreen(!isFullScreen);
        }
      } else if (e.key === '1') {
        setVisualizer('ambient');
      } else if (e.key === '2') {
        setVisualizer('party');
      } else if (e.key === '3') {
        setVisualizer('lyrics');
      } else if (e.key === '4') {
        setVisualizer('universe');
      } else if (e.key === '5') {
        setVisualizer('star');
      } else if (e.key === ' ') {
        if (
          target &&
          (target.tagName === 'BUTTON' ||
            target.tagName === 'A' ||
            target.closest('[role="button"], [role="switch"], [role="slider"], [role="radio"], [role="tab"]'))
        ) {
          return;
        }
        e.preventDefault();
        const isPlaying = useSonoraStore.getState().playback.isPlaying;
        onPlaybackActionRef.current(isPlaying ? 'pause' : 'play');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setVisualizer]);
}
