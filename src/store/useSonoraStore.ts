import { create } from 'zustand';
import { DEFAULT_CLIENT_SETTINGS, getElectronAPI } from '@/services/electronBridge';
import { DEMO_TRACKS } from '@/services/mockSpotify';
import {
  ArtworkPalette,
  PlaybackState,
  ScreenRoute,
  SonoraSettings,
  SpotifyConnectionStatus,
  VisualizerMode,
  WindowStateInfo,
} from '@/types/sonora';
import { applyPaletteCssVars, extractPaletteFromArtwork, PRESET_PALETTES } from '@/utils/artworkPalette';
import { getLiveProgressMs } from '@/utils/playbackClock';
import { deriveSongVibe, SongVibeProfile } from '@/utils/songVibe';

function detectInitialPlatform(): 'darwin' | 'win32' | 'linux' {
  if (typeof navigator === 'undefined') return 'win32';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'darwin';
  if (ua.includes('linux')) return 'linux';
  return 'win32';
}

interface SonoraStoreState {
  route: ScreenRoute;
  visualizer: VisualizerMode;
  isDemoMode: boolean;
  demoTrackIndex: number;
  demoIsPlaying: boolean;
  demoProgressMs: number;
  hudVisible: boolean;
  likedTrackIds: Record<string, boolean>;
  palette: ArtworkPalette;
  vibe: SongVibeProfile;
  autoMatchVisualizer: boolean;
  settings: SonoraSettings;
  connectionStatus: SpotifyConnectionStatus;
  playback: PlaybackState;
  windowState: WindowStateInfo;

  setRoute: (route: ScreenRoute) => void;
  setVisualizer: (mode: VisualizerMode) => void;
  setHudVisible: (visible: boolean) => void;
  toggleLikeTrack: (trackId: string) => void;
  setAutoMatchVisualizer: (enabled: boolean) => void;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  demoControl: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek', value?: number) => void;
  setPlayback: (playback: PlaybackState) => void;
  setConnectionStatus: (status: SpotifyConnectionStatus) => void;
  setWindowState: (state: WindowStateInfo) => void;
  loadSettings: () => Promise<void>;
  updateSettings: (partial: Partial<SonoraSettings>, options?: { persist?: boolean }) => Promise<void>;
  refreshPaletteForArtwork: (artUrl: string) => Promise<void>;
}

const INITIAL_PALETTE = PRESET_PALETTES['crimson-noir'];
const INITIAL_VIBE = deriveSongVibe(null, INITIAL_PALETTE);

export const useSonoraStore = create<SonoraStoreState>((set, get) => ({
  route: 'welcome',
  visualizer: 'universe',
  isDemoMode: false,
  demoTrackIndex: 0,
  demoIsPlaying: true,
  demoProgressMs: 14_000,
  hudVisible: true,
  likedTrackIds: {},
  palette: INITIAL_PALETTE,
  vibe: INITIAL_VIBE,
  autoMatchVisualizer: false,
  settings: DEFAULT_CLIENT_SETTINGS,
  connectionStatus: {
    connected: false,
    hasClientId: false,
    clientIdSource: 'none',
    user: null,
    expiresAt: null,
    error: null,
  },
  playback: {
    isPlaying: false,
    progressMs: 0,
    timestamp: Date.now(),
    track: null,
    device: null,
    hasActiveDevice: false,
    isDemoMode: false,
    error: null,
  },
  windowState: {
    isMaximized: false,
    isFullScreen: false,
    platform: detectInitialPlatform(),
    appVersion: '1.0.0',
  },

  setRoute: (route) => {
    if (route === 'lyrics') {
      set({ route: 'lyrics', visualizer: 'lyrics' });
      return;
    }
    set({ route });
  },

  setVisualizer: (visualizer) => set({ visualizer }),

  setHudVisible: (hudVisible) => {
    if (get().hudVisible === hudVisible) return;
    set({ hudVisible });
  },

  toggleLikeTrack: (trackId) =>
    set((state) => ({
      likedTrackIds: {
        ...state.likedTrackIds,
        [trackId]: !state.likedTrackIds[trackId],
      },
    })),

  setAutoMatchVisualizer: (autoMatchVisualizer) => {
    set({ autoMatchVisualizer });
    if (autoMatchVisualizer) {
      const v = get().vibe;
      if (get().visualizer !== 'lyrics') {
        set({ visualizer: v.suggestedVisualizer });
      }
    }
  },

  enterDemoMode: () => {
    const track = DEMO_TRACKS[get().demoTrackIndex];
    set({
      isDemoMode: true,
      demoIsPlaying: true,
      route: 'now-playing',
      playback: {
        isPlaying: true,
        progressMs: get().demoProgressMs,
        timestamp: Date.now(),
        track,
        device: {
          id: 'sonora-demo-device',
          name: 'SONORA Studio Preview',
          type: 'Computer',
          isActive: true,
          volumePercent: 85,
        },
        hasActiveDevice: true,
        isDemoMode: true,
        error: null,
      },
    });
    void get().refreshPaletteForArtwork(track.albumArtUrl);
  },

  exitDemoMode: () => set({ isDemoMode: false }),

  demoControl: (action, value) => {
    const state = get();
    let idx = state.demoTrackIndex;
    let isPlaying = state.demoIsPlaying;
    let progress = state.demoIsPlaying ? getLiveProgressMs() : state.demoProgressMs;

    if (action === 'play') isPlaying = true;
    if (action === 'pause') isPlaying = false;
    if (action === 'next') {
      idx = (idx + 1) % DEMO_TRACKS.length;
      progress = 0;
      isPlaying = true;
    }
    if (action === 'previous') {
      idx = (idx - 1 + DEMO_TRACKS.length) % DEMO_TRACKS.length;
      progress = 0;
      isPlaying = true;
    }
    if (action === 'seek' && typeof value === 'number') {
      progress = Math.max(0, Math.min(DEMO_TRACKS[idx].durationMs, value));
    }

    const track = DEMO_TRACKS[idx];
    set({
      demoTrackIndex: idx,
      demoIsPlaying: isPlaying,
      demoProgressMs: progress,
      playback: {
        ...state.playback,
        isPlaying,
        progressMs: progress,
        timestamp: Date.now(),
        track,
        isDemoMode: true,
      },
    });
    if (idx !== state.demoTrackIndex) {
      void get().refreshPaletteForArtwork(track.albumArtUrl);
    }
  },

  setPlayback: (playback) => {
    const prev = get().playback;
    const prevId = prev.track?.id;
    const nextId = playback.track?.id;

    // Avoid redundant React re-renders on steady 3s Spotify polls when only progressMs advanced smoothly
    const isMateriallyUnchanged =
      prevId === nextId &&
      prev.isPlaying === playback.isPlaying &&
      prev.hasActiveDevice === playback.hasActiveDevice &&
      prev.isDemoMode === playback.isDemoMode &&
      prev.device?.id === playback.device?.id &&
      prev.device?.volumePercent === playback.device?.volumePercent &&
      prev.shuffleState === playback.shuffleState &&
      prev.repeatState === playback.repeatState &&
      prev.error === playback.error &&
      Math.abs(getLiveProgressMs() - playback.progressMs) <= 1400;

    if (isMateriallyUnchanged) {
      return;
    }

    set({ playback });
    if (playback.track?.albumArtUrl && nextId !== prevId) {
      void get().refreshPaletteForArtwork(playback.track.albumArtUrl);
    }
  },

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  setWindowState: (windowState) => set({ windowState }),

  loadSettings: async () => {
    const api = getElectronAPI();
    if (!api) return;
    const settings = await api.settings.get();
    set({ settings, visualizer: settings.defaultVisualizer });
    const art = get().playback.track?.albumArtUrl || '';
    void get().refreshPaletteForArtwork(art);
  },

  updateSettings: async (partial, options) => {
    const api = getElectronAPI();
    const persist = options?.persist !== false;
    const optimistic = { ...get().settings, ...partial };
    set({ settings: optimistic });
    if (api && persist) {
      const saved = await api.settings.update(partial);
      set({ settings: saved });
    }
    if (partial.themePreset) {
      const art = get().playback.track?.albumArtUrl || '';
      void get().refreshPaletteForArtwork(art);
    }
  },

  refreshPaletteForArtwork: async (artUrl) => {
    const preset = get().settings.themePreset;
    const palette = await extractPaletteFromArtwork(artUrl, preset);
    const vibe = deriveSongVibe(get().playback.track, palette);
    applyPaletteCssVars(palette, vibe);
    set({ palette, vibe });
    if (get().autoMatchVisualizer && get().visualizer !== 'lyrics') {
      set({ visualizer: vibe.suggestedVisualizer });
    }
  },
}));
