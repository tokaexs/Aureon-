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

interface SonoraStoreState {
  route: ScreenRoute;
  visualizer: VisualizerMode;
  isDemoMode: boolean;
  demoTrackIndex: number;
  demoIsPlaying: boolean;
  demoProgressMs: number;
  showLyricsPanel: boolean;
  hudVisible: boolean;
  palette: ArtworkPalette;
  vibe: SongVibeProfile;
  autoMatchVisualizer: boolean;
  settings: SonoraSettings;
  connectionStatus: SpotifyConnectionStatus;
  playback: PlaybackState;
  windowState: WindowStateInfo;

  setRoute: (route: ScreenRoute) => void;
  setVisualizer: (mode: VisualizerMode) => void;
  setShowLyricsPanel: (show: boolean) => void;
  setHudVisible: (visible: boolean) => void;
  setAutoMatchVisualizer: (enabled: boolean) => void;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  demoControl: (action: 'play' | 'pause' | 'next' | 'previous' | 'seek', value?: number) => void;
  tickDemoProgress: (deltaMs: number) => void;
  setPlayback: (playback: PlaybackState) => void;
  setConnectionStatus: (status: SpotifyConnectionStatus) => void;
  setWindowState: (state: WindowStateInfo) => void;
  loadSettings: () => Promise<void>;
  updateSettings: (partial: Partial<SonoraSettings>) => Promise<void>;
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
  showLyricsPanel: false,
  hudVisible: true,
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
    platform: 'darwin',
    appVersion: '1.0.0',
  },

  setRoute: (route) => {
    set({ route });
    if (route === 'lyrics') {
      set({ visualizer: 'lyrics' });
    }
  },

  setVisualizer: (visualizer) => set({ visualizer }),

  setShowLyricsPanel: (showLyricsPanel) => set({ showLyricsPanel }),

  setHudVisible: (hudVisible) => set({ hudVisible }),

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

  tickDemoProgress: (deltaMs) => {
    const state = get();
    if (!state.isDemoMode || !state.demoIsPlaying) return;
    const track = DEMO_TRACKS[state.demoTrackIndex];
    let nextProgress = state.demoProgressMs + deltaMs;
    if (nextProgress >= track.durationMs) {
      const nextIdx = (state.demoTrackIndex + 1) % DEMO_TRACKS.length;
      const nextTrack = DEMO_TRACKS[nextIdx];
      set({
        demoTrackIndex: nextIdx,
        demoProgressMs: 0,
        playback: {
          ...state.playback,
          progressMs: 0,
          timestamp: Date.now(),
          track: nextTrack,
        },
      });
      void get().refreshPaletteForArtwork(nextTrack.albumArtUrl);
      return;
    }
    set({
      demoProgressMs: nextProgress,
      playback: {
        ...state.playback,
        progressMs: nextProgress,
        timestamp: Date.now(),
      },
    });
  },

  setPlayback: (playback) => {
    const prevId = get().playback.track?.id;
    set({ playback });
    if (playback.track?.albumArtUrl && playback.track.id !== prevId) {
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

  updateSettings: async (partial) => {
    const api = getElectronAPI();
    const optimistic = { ...get().settings, ...partial };
    set({ settings: optimistic });
    if (api) {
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
