import { create } from 'zustand';
import { DEFAULT_CLIENT_SETTINGS, getElectronAPI } from '@/services/electronBridge';
import { DEMO_PLAYLISTS, DEMO_TRACKS } from '@/services/mockSpotify';
import {
  ArtworkPalette,
  MusicProvider,
  PlaybackState,
  ScreenRoute,
  SonoraPlaylist,
  SonoraSettings,
  SpotifyConnectionStatus,
  VisualizerMode,
  WindowStateInfo,
  YtMusicConnectionStatus,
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

const STORAGE_LIKES_KEY = 'sonora_liked_tracks_v1';
const STORAGE_PLAYLISTS_KEY = 'sonora_custom_playlists_v1';

function loadStoredLikes(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_LIKES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function saveStoredLikes(likes: Record<string, boolean>): void {
  try {
    localStorage.setItem(STORAGE_LIKES_KEY, JSON.stringify(likes));
  } catch {
    // Ignore storage restriction
  }
}

function loadStoredCustomPlaylists(): SonoraPlaylist[] {
  try {
    const raw = localStorage.getItem(STORAGE_PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SonoraPlaylist[]) : [];
  } catch {
    return [];
  }
}

function saveStoredCustomPlaylists(playlists: SonoraPlaylist[]): void {
  try {
    const custom = playlists.filter((p) => p.isCustom);
    localStorage.setItem(STORAGE_PLAYLISTS_KEY, JSON.stringify(custom));
  } catch {
    // Ignore storage restriction
  }
}

export type RepeatMode = 'off' | 'context' | 'track';

interface SonoraStoreState {
  route: ScreenRoute;
  visualizer: VisualizerMode;
  isDemoMode: boolean;
  demoTrackIndex: number;
  demoIsPlaying: boolean;
  demoProgressMs: number;
  demoVolume: number;
  shuffleOn: boolean;
  repeatState: RepeatMode;
  activeQueueTrackIds: string[] | null;
  playlists: SonoraPlaylist[];
  selectedPlaylistId: string;
  openCreatePlaylist: boolean;
  hudVisible: boolean;
  likedTrackIds: Record<string, boolean>;
  palette: ArtworkPalette;
  vibe: SongVibeProfile;
  autoMatchVisualizer: boolean;
  settings: SonoraSettings;
  activeProvider: MusicProvider;
  connectionStatus: SpotifyConnectionStatus;
  ytMusicStatus: YtMusicConnectionStatus;
  playback: PlaybackState;
  windowState: WindowStateInfo;

  setRoute: (route: ScreenRoute) => void;
  setVisualizer: (mode: VisualizerMode) => void;
  setHudVisible: (visible: boolean) => void;
  toggleLikeTrack: (trackId: string) => boolean;
  setShuffleOn: (enabled: boolean) => void;
  setRepeatState: (mode: RepeatMode) => void;
  setSelectedPlaylistId: (id: string) => void;
  setOpenCreatePlaylist: (open: boolean) => void;
  createPlaylist: (name: string, description: string, trackIds: string[]) => SonoraPlaylist;
  deletePlaylist: (id: string) => void;
  toggleTrackInPlaylist: (playlistId: string, trackId: string) => void;
  setAutoMatchVisualizer: (enabled: boolean) => void;
  enterDemoMode: (options?: { navigate?: boolean }) => void;
  exitDemoMode: () => void;
  playDemoTrackById: (trackId: string, queueTrackIds?: string[] | null, options?: { navigate?: boolean }) => void;
  demoControl: (
    action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume',
    value?: number,
    options?: { autoAdvance?: boolean }
  ) => void;
  setPlayback: (playback: PlaybackState) => void;
  setActiveProvider: (provider: MusicProvider) => void;
  setConnectionStatus: (status: SpotifyConnectionStatus) => void;
  setYtMusicStatus: (status: YtMusicConnectionStatus) => void;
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
  demoVolume: 85,
  shuffleOn: false,
  repeatState: 'context',
  activeQueueTrackIds: null,
  playlists: [...DEMO_PLAYLISTS, ...loadStoredCustomPlaylists()],
  selectedPlaylistId: DEMO_PLAYLISTS[0].id,
  openCreatePlaylist: false,
  hudVisible: true,
  likedTrackIds: loadStoredLikes(),
  palette: INITIAL_PALETTE,
  vibe: INITIAL_VIBE,
  autoMatchVisualizer: false,
  settings: DEFAULT_CLIENT_SETTINGS,
  activeProvider: 'spotify',
  connectionStatus: {
    connected: false,
    hasClientId: false,
    clientIdSource: 'none',
    user: null,
    expiresAt: null,
    error: null,
  },
  ytMusicStatus: {
    connected: false,
    isOpen: false,
    signedIn: false,
    accountName: null,
    avatarUrl: null,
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

  setRoute: (route) => set({ route }),

  setVisualizer: (visualizer) => set({ visualizer }),

  setHudVisible: (hudVisible) => {
    if (get().hudVisible === hudVisible) return;
    set({ hudVisible });
  },

  toggleLikeTrack: (trackId) => {
    const nextVal = !get().likedTrackIds[trackId];
    const updated = { ...get().likedTrackIds, [trackId]: nextVal };
    if (!nextVal) delete updated[trackId];
    saveStoredLikes(updated);
    set({ likedTrackIds: updated });
    return nextVal;
  },

  setShuffleOn: (shuffleOn) => set({ shuffleOn }),

  setRepeatState: (repeatState) => set({ repeatState }),

  setSelectedPlaylistId: (selectedPlaylistId) => set({ selectedPlaylistId }),

  setOpenCreatePlaylist: (openCreatePlaylist) => set({ openCreatePlaylist }),

  createPlaylist: (name, description, trackIds) => {
    const created: SonoraPlaylist = {
      id: `pl-custom-${Date.now()}`,
      name: name.trim() || 'Untitled Mix',
      description: description.trim() || 'Custom SONORA mix',
      trackIds: trackIds.length > 0 ? trackIds : [DEMO_TRACKS[0].id],
      isCustom: true,
    };
    const next = [...get().playlists, created];
    saveStoredCustomPlaylists(next);
    set({ playlists: next, selectedPlaylistId: created.id, openCreatePlaylist: false });
    return created;
  },

  deletePlaylist: (id) => {
    const next = get().playlists.filter((p) => p.id !== id || !p.isCustom);
    saveStoredCustomPlaylists(next);
    set({
      playlists: next,
      selectedPlaylistId:
        get().selectedPlaylistId === id ? (next[0]?.id ?? '') : get().selectedPlaylistId,
    });
  },

  toggleTrackInPlaylist: (playlistId, trackId) => {
    const next = get().playlists.map((p) => {
      if (p.id !== playlistId) return p;
      const exists = p.trackIds.includes(trackId);
      return {
        ...p,
        trackIds: exists ? p.trackIds.filter((id) => id !== trackId) : [...p.trackIds, trackId],
      };
    });
    saveStoredCustomPlaylists(next);
    set({ playlists: next });
  },

  setAutoMatchVisualizer: (autoMatchVisualizer) => {
    set({ autoMatchVisualizer });
    if (autoMatchVisualizer) {
      const v = get().vibe;
      if (get().visualizer !== 'lyrics') {
        set({ visualizer: v.suggestedVisualizer });
      }
    }
  },

  enterDemoMode: (options) => {
    const state = get();
    const track = DEMO_TRACKS[state.demoTrackIndex] ?? DEMO_TRACKS[0];
    const shouldNavigate = options?.navigate !== false;
    set({
      isDemoMode: true,
      demoIsPlaying: true,
      route: shouldNavigate ? 'now-playing' : state.route,
      playback: {
        isPlaying: true,
        progressMs: state.demoProgressMs,
        timestamp: Date.now(),
        track,
        device: {
          id: 'sonora-demo-device',
          name: 'SONORA Studio Preview',
          type: 'Computer',
          isActive: true,
          volumePercent: state.demoVolume,
        },
        hasActiveDevice: true,
        isDemoMode: true,
        shuffleState: state.shuffleOn,
        repeatState: state.repeatState,
        error: null,
      },
    });
    void get().refreshPaletteForArtwork(track.albumArtUrl);
  },

  exitDemoMode: () => set({ isDemoMode: false }),

  playDemoTrackById: (trackId, queueTrackIds = null, options) => {
    const idx = DEMO_TRACKS.findIndex((t) => t.id === trackId);
    if (idx < 0) return;
    set({
      demoTrackIndex: idx,
      demoProgressMs: 0,
      demoIsPlaying: true,
      activeQueueTrackIds: queueTrackIds,
    });
    get().enterDemoMode({ navigate: options?.navigate !== false });
  },

  demoControl: (action, value, options) => {
    const state = get();
    const queueIds =
      state.activeQueueTrackIds && state.activeQueueTrackIds.length > 0
        ? state.activeQueueTrackIds
        : DEMO_TRACKS.map((t) => t.id);

    let idx = state.demoTrackIndex;
    let isPlaying = state.demoIsPlaying;
    let progress = state.demoIsPlaying ? getLiveProgressMs() : state.demoProgressMs;
    let volume = state.demoVolume;

    if (action === 'volume' && typeof value === 'number') {
      volume = Math.min(100, Math.max(0, Math.round(value)));
      set({
        demoVolume: volume,
        playback: {
          ...state.playback,
          device: state.playback.device
            ? { ...state.playback.device, volumePercent: volume }
            : {
                id: 'sonora-demo-device',
                name: 'SONORA Studio Preview',
                type: 'Computer',
                isActive: true,
                volumePercent: volume,
              },
        },
      });
      return;
    }

    if (action === 'play') isPlaying = true;
    if (action === 'pause') isPlaying = false;

    const currentTrack = DEMO_TRACKS[idx] ?? DEMO_TRACKS[0];
    const qPos = Math.max(0, queueIds.indexOf(currentTrack.id));

    if (action === 'next') {
      if (options?.autoAdvance && state.repeatState === 'track') {
        progress = 0;
        isPlaying = true;
      } else if (state.shuffleOn && queueIds.length > 1) {
        const candidates = queueIds.filter((id) => id !== currentTrack.id);
        const pickedId = candidates[Math.floor(Math.random() * candidates.length)];
        const pickedIdx = DEMO_TRACKS.findIndex((t) => t.id === pickedId);
        if (pickedIdx >= 0) idx = pickedIdx;
        progress = 0;
        isPlaying = true;
      } else if (options?.autoAdvance && state.repeatState === 'off' && qPos === queueIds.length - 1) {
        progress = currentTrack.durationMs;
        isPlaying = false;
      } else {
        const nextId = queueIds[(qPos + 1) % queueIds.length];
        const nextIdx = DEMO_TRACKS.findIndex((t) => t.id === nextId);
        idx = nextIdx >= 0 ? nextIdx : (idx + 1) % DEMO_TRACKS.length;
        progress = 0;
        isPlaying = true;
      }
    }

    if (action === 'previous') {
      if (progress > 3500) {
        progress = 0;
        isPlaying = true;
      } else if (state.shuffleOn && queueIds.length > 1) {
        const candidates = queueIds.filter((id) => id !== currentTrack.id);
        const pickedId = candidates[Math.floor(Math.random() * candidates.length)];
        const pickedIdx = DEMO_TRACKS.findIndex((t) => t.id === pickedId);
        if (pickedIdx >= 0) idx = pickedIdx;
        progress = 0;
        isPlaying = true;
      } else {
        const prevId = queueIds[(qPos - 1 + queueIds.length) % queueIds.length];
        const prevIdx = DEMO_TRACKS.findIndex((t) => t.id === prevId);
        idx = prevIdx >= 0 ? prevIdx : (idx - 1 + DEMO_TRACKS.length) % DEMO_TRACKS.length;
        progress = 0;
        isPlaying = true;
      }
    }

    if (action === 'seek' && typeof value === 'number') {
      progress = Math.max(0, Math.min(DEMO_TRACKS[idx].durationMs, value));
    }

    const track = DEMO_TRACKS[idx] ?? DEMO_TRACKS[0];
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
        shuffleState: state.shuffleOn,
        repeatState: state.repeatState,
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

    set({
      playback,
      ...(typeof playback.shuffleState === 'boolean' ? { shuffleOn: playback.shuffleState } : {}),
      ...(playback.repeatState ? { repeatState: playback.repeatState } : {}),
    });
    if (playback.track?.albumArtUrl && nextId !== prevId) {
      void get().refreshPaletteForArtwork(playback.track.albumArtUrl);
    }
  },

  setActiveProvider: (activeProvider) => set({ activeProvider }),

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  setYtMusicStatus: (ytMusicStatus) => set({ ytMusicStatus }),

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
