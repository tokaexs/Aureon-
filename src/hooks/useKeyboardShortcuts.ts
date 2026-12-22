import { useEffect, useRef } from 'react';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';

export async function toggleAppFullscreen(): Promise<void> {
  const api = getElectronAPI();
  if (api) {
    const isFullScreen = useCleflyricStore.getState().windowState.isFullScreen;
    await api.window.setFullScreen(!isFullScreen);
    return;
  }

  if (typeof document !== 'undefined') {
    const store = useCleflyricStore.getState();
    const currentlyFullScreen = Boolean(document.fullscreenElement) || store.windowState.isFullScreen;
    const nextFullScreen = !currentlyFullScreen;

    store.setWindowState({
      ...store.windowState,
      isFullScreen: nextFullScreen,
    });

    if (nextFullScreen) {
      if (document.fullscreenEnabled && !document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      }
    } else if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }
}

export function useKeyboardShortcuts(
  onPlaybackAction: (action: 'play' | 'pause' | 'next' | 'previous') => void
) {
  const setVisualizer = useCleflyricStore((s) => s.setVisualizer);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const setWindowState = useCleflyricStore((s) => s.setWindowState);

  const onPlaybackActionRef = useRef(onPlaybackAction);
  onPlaybackActionRef.current = onPlaybackAction;

  useEffect(() => {
    const api = getElectronAPI();
    if (!api) {
      let hadDomFullscreen = Boolean(document.fullscreenElement);
      const onFullscreenChange = () => {
        const isDomFs = Boolean(document.fullscreenElement);
        if (isDomFs) {
          hadDomFullscreen = true;
          const current = useCleflyricStore.getState().windowState;
          setWindowState({ ...current, isFullScreen: true });
        } else if (hadDomFullscreen) {
          hadDomFullscreen = false;
          const current = useCleflyricStore.getState().windowState;
          setWindowState({ ...current, isFullScreen: false });
        }
      };
      document.addEventListener('fullscreenchange', onFullscreenChange);
      return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
    }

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
          setRoute('lyrics');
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
          const isPlaying = useCleflyricStore.getState().playback.isPlaying;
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
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useCleflyricStore.getState().setSearchOpen(true);
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey || inInput) return;

      if (e.key === 'Escape' && useCleflyricStore.getState().windowState.isFullScreen) {
        void toggleAppFullscreen();
      } else if (e.key === '/') {
        e.preventDefault();
        useCleflyricStore.getState().setSearchOpen(true);
      } else if (e.key === 'q' || e.key === 'Q') {
        const s = useCleflyricStore.getState();
        s.setQueueOpen(!s.queueOpen);
      } else if (e.key === 'f' || e.key === 'F') {
        void toggleAppFullscreen();
      } else if (e.key === '1') {
        setVisualizer('ambient');
        if (useCleflyricStore.getState().route === 'lyrics') setRoute('now-playing');
      } else if (e.key === '2') {
        setVisualizer('party');
        if (useCleflyricStore.getState().route === 'lyrics') setRoute('now-playing');
      } else if (e.key === '3') {
        setVisualizer('lyrics');
        setRoute('lyrics');
      } else if (e.key === '4') {
        setVisualizer('universe');
        if (useCleflyricStore.getState().route === 'lyrics') setRoute('now-playing');
      } else if (e.key === '5') {
        setVisualizer('star');
        if (useCleflyricStore.getState().route === 'lyrics') setRoute('now-playing');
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
        const isPlaying = useCleflyricStore.getState().playback.isPlaying;
        onPlaybackActionRef.current(isPlaying ? 'pause' : 'play');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setRoute, setVisualizer]);
}
