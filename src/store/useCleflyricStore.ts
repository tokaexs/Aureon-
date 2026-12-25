import { create } from 'zustand';
import { DEFAULT_CLIENT_SETTINGS, getElectronAPI } from '@/services/electronBridge';
import {
  ArtworkPalette,
  ElementsSubMode,
  HogwartsHouseOverride,
  MusicProvider,
  PlaybackState,
  ScreenRoute,
  CleflyricPlaylist,
  CleflyricSettings,
  SpotifyConnectionStatus,
  SpotifyPlaylistSummary,
  StarFormationOverride,
  TrackMetadata,
  VisualizerMode,
  VisualizerPreset,
  WindowStateInfo,
  YtMusicConnectionStatus,
} from '@/types/cleflyric';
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

const STORAGE_LIKES_KEY = 'cleflyric_liked_tracks_v1';
const STORAGE_PLAYLISTS_KEY = 'cleflyric_custom_playlists_v1';
const STORAGE_PRESETS_KEY = 'cleflyric_visualizer_presets_v1';
const STORAGE_TOP_BAR_THEMES_KEY = 'cleflyric_top_bar_themes_v1';
const STORAGE_LYRIC_OFFSET_KEY = 'cleflyric_lyric_offset_ms_v1';
const STORAGE_ELEMENTS_SUBMODE_KEY = 'cleflyric:elements-submode';
const STORAGE_STARTUP_ANIM_KEY = 'cleflyric_show_startup_animation_v1';

function loadStoredStartupAnimation(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_STARTUP_ANIM_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function saveStoredStartupAnimation(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_STARTUP_ANIM_KEY, String(enabled));
  } catch {
    // Ignore storage restrictions
  }
}

function loadStoredElementsSubMode(): ElementsSubMode {
  try {
    const raw = localStorage.getItem(STORAGE_ELEMENTS_SUBMODE_KEY);
    return raw === 'constellation-bond' ? 'constellation-bond' : 'quantum-reactor';
  } catch {
    return 'quantum-reactor';
  }
}

const LEGACY_STORAGE_KEYS: Record<string, string> = {
  [STORAGE_LIKES_KEY]: 'sonora_liked_tracks_v1',
  [STORAGE_PLAYLISTS_KEY]: 'sonora_custom_playlists_v1',
  [STORAGE_PRESETS_KEY]: 'sonora_visualizer_presets_v1',
  [STORAGE_TOP_BAR_THEMES_KEY]: 'sonora_top_bar_themes_v1',
  [STORAGE_LYRIC_OFFSET_KEY]: 'sonora_lyric_offset_ms_v1',
};

function readStorageWithLegacyFallback(key: string): string | null {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const legacyKey = LEGACY_STORAGE_KEYS[key];
  return legacyKey ? localStorage.getItem(legacyKey) : null;
}
let paletteRequestToken = 0;

function normalizeLyricOffsetMs(value: number): number {
  return Math.max(-2000, Math.min(2000, Math.round(value / 50) * 50));
}

function loadStoredLyricOffsetMs(): number {
  try {
    const stored = readStorageWithLegacyFallback(STORAGE_LYRIC_OFFSET_KEY);
    return stored === null ? 0 : normalizeLyricOffsetMs(Number(stored) || 0);
  } catch {
    return 0;
  }
}

export const MAX_TOP_BAR_THEMES = 6;

const DEFAULT_TOP_BAR_THEMES: VisualizerMode[] = [
  'ambient',
  'party',
  'lyrics',
  'star',
  'universe',
  'particle-dissolve',
];

const ALL_VALID_THEMES = new Set<VisualizerMode>([
  'ambient',
  'party',
  'lyrics',
  'universe',
  'star',
  'particle-dissolve',
  'watercolor',
  'scrapbook',
  'kinetic-flow',
  'glyph-motion',
  'neon-cards',
  'dj',
  'constellation-wave',
  'plasma-wave',
  'doom',
  'lyric-cover',
  'desktop-editorial',
  'studio-ui',
  'code-ide',
  'orbit-kinetic',
  'hogwarts',
  'periodic-table',
  'nucleosynthesis',
]);

function loadStoredTopBarThemes(): VisualizerMode[] {
  try {
    const raw = readStorageWithLegacyFallback(STORAGE_TOP_BAR_THEMES_KEY);
    if (!raw) return DEFAULT_TOP_BAR_THEMES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_TOP_BAR_THEMES;
    const seen = new Set<VisualizerMode>();
    const valid: VisualizerMode[] = [];
    for (const rawMode of parsed) {
      const normalized = rawMode === 'crt-code' ? 'code-ide' : rawMode;
      if (ALL_VALID_THEMES.has(normalized) && !seen.has(normalized)) {
        seen.add(normalized);
        valid.push(normalized);
      }
    }
    if (valid.length === 0) return DEFAULT_TOP_BAR_THEMES;
    if (valid.length > MAX_TOP_BAR_THEMES) {
      const trimmed = valid.slice(0, MAX_TOP_BAR_THEMES);
      saveStoredTopBarThemes(trimmed);
      return trimmed;
    }
    return valid;
  } catch {
    return DEFAULT_TOP_BAR_THEMES;
  }
}

function saveStoredTopBarThemes(themes: VisualizerMode[]): void {
  try {
    localStorage.setItem(
      STORAGE_TOP_BAR_THEMES_KEY,
      JSON.stringify(themes.slice(0, MAX_TOP_BAR_THEMES))
    );
  } catch {
    // Ignore storage restriction
  }
}

function loadStoredPresets(): VisualizerPreset[] {
  try {
    const raw = readStorageWithLegacyFallback(STORAGE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Array<Omit<VisualizerPreset, 'mode'> & { mode: string }>).map((preset) =>
      preset.mode === 'crt-code'
        ? { ...preset, mode: 'code-ide' as VisualizerMode }
        : (preset as VisualizerPreset)
    );
  } catch {
    return [];
  }
}

function saveStoredPresets(presets: VisualizerPreset[]): void {
  try {
    localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage restriction
  }
}

function loadStoredLikes(): Record<string, boolean> {
  try {
    const raw = readStorageWithLegacyFallback(STORAGE_LIKES_KEY);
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

function loadStoredCustomPlaylists(): CleflyricPlaylist[] {
  try {
    const raw = readStorageWithLegacyFallback(STORAGE_PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CleflyricPlaylist[]) : [];
  } catch {
    return [];
  }
}

function saveStoredCustomPlaylists(playlists: CleflyricPlaylist[]): void {
  try {
    const custom = playlists.filter((p) => p.isCustom);
    localStorage.setItem(STORAGE_PLAYLISTS_KEY, JSON.stringify(custom));
  } catch {
    // Ignore storage restriction
  }
}

export type RepeatMode = 'off' | 'context' | 'track';

interface CleflyricStoreState {
  route: ScreenRoute;
  lastNonSettingsRoute: ScreenRoute;
  visualizer: VisualizerMode;
  shuffleOn: boolean;
  repeatState: RepeatMode;
  activeQueueTrackIds: string[] | null;
  knownTracks: Record<string, TrackMetadata>;
  playlists: CleflyricPlaylist[];
  selectedPlaylistId: string;
  openCreatePlaylist: boolean;
  sidebarCollapsed: boolean;
  hudVisible: boolean;
  queueOpen: boolean;
  searchOpen: boolean;
  miniPlayer: boolean;
  lyricOffsetMs: number;
  starFormationOverride: StarFormationOverride;
  partyStageMode: 'tunnel' | 'stage' | 'gold';
  elementsSubMode: ElementsSubMode;
  hogwartsHouseOverride: HogwartsHouseOverride;
  hogwartsSortNonce: number;
  particleDensity: number;
  colorLock: boolean;
  beatSync: boolean;
  topBarThemes: VisualizerMode[];
  visualizerPresets: VisualizerPreset[];
  likedTrackIds: Record<string, boolean>;
  palette: ArtworkPalette;
  vibe: SongVibeProfile;
  autoMatchVisualizer: boolean;
  settings: CleflyricSettings;
  activeProvider: MusicProvider;
  connectionStatus: SpotifyConnectionStatus;
  ytMusicStatus: YtMusicConnectionStatus;
  playback: PlaybackState;
  windowState: WindowStateInfo;

  setRoute: (route: ScreenRoute) => void;
  setVisualizer: (mode: VisualizerMode) => void;
  setHudVisible: (visible: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setMiniPlayer: (enabled: boolean) => void;
  setLyricOffsetMs: (offsetMs: number) => void;
  setStarFormationOverride: (formation: StarFormationOverride) => void;
  setPartyStageMode: (mode: 'tunnel' | 'stage' | 'gold') => void;
  setElementsSubMode: (mode: ElementsSubMode) => void;
  setHogwartsHouseOverride: (house: HogwartsHouseOverride) => void;
  rerollHogwartsHouse: () => void;
  setParticleDensity: (density: number) => void;
  setColorLock: (locked: boolean) => void;
  setBeatSync: (enabled: boolean) => void;
  toggleTopBarTheme: (mode: VisualizerMode) => void;
  moveTopBarTheme: (mode: VisualizerMode, direction: -1 | 1) => void;
  resetTopBarThemes: () => void;
  saveVisualizerPreset: (name: string) => VisualizerPreset;
  applyVisualizerPreset: (id: string) => void;
  deleteVisualizerPreset: (id: string) => void;
  enqueueTrack: (trackId: string) => void;
  moveTrackInPlaylist: (playlistId: string, fromIndex: number, toIndex: number) => void;
  toggleLikeTrack: (trackId: string) => boolean;
  setShuffleOn: (enabled: boolean) => void;
  setRepeatState: (mode: RepeatMode) => void;
  setSelectedPlaylistId: (id: string) => void;
  setOpenCreatePlaylist: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  createPlaylist: (name: string, description: string, trackIds: string[]) => CleflyricPlaylist;
  deletePlaylist: (id: string) => void;
  toggleTrackInPlaylist: (playlistId: string, trackId: string) => void;
  setAutoMatchVisualizer: (enabled: boolean) => void;
  registerTracks: (tracks: TrackMetadata[]) => void;
  setSpotifyPlaylists: (items: SpotifyPlaylistSummary[]) => void;
  setPlaylistTrackIds: (playlistId: string, trackIds: string[]) => void;
  setPlayback: (playback: PlaybackState) => void;
  setActiveProvider: (provider: MusicProvider) => void;
  setConnectionStatus: (status: SpotifyConnectionStatus) => void;
  setYtMusicStatus: (status: YtMusicConnectionStatus) => void;
  setWindowState: (state: WindowStateInfo) => void;
  loadSettings: () => Promise<void>;
  updateSettings: (partial: Partial<CleflyricSettings>, options?: { persist?: boolean }) => Promise<void>;
  refreshPaletteForArtwork: (artUrl: string) => Promise<void>;
}

const INITIAL_PALETTE = PRESET_PALETTES['crimson-noir'];
const INITIAL_VIBE = deriveSongVibe(null, INITIAL_PALETTE);

export const useCleflyricStore = create<CleflyricStoreState>((set, get) => ({
  route: 'welcome',
  lastNonSettingsRoute: 'now-playing',
  visualizer: 'universe',
  shuffleOn: false,
  repeatState: 'context',
  activeQueueTrackIds: null,
  knownTracks: {},
  playlists: loadStoredCustomPlaylists(),
  selectedPlaylistId: loadStoredCustomPlaylists()[0]?.id ?? '',
  openCreatePlaylist: false,
  sidebarCollapsed: false,
  hudVisible: true,
  queueOpen: false,
  searchOpen: false,
  miniPlayer: false,
  lyricOffsetMs: loadStoredLyricOffsetMs(),
  starFormationOverride: 'auto',
  partyStageMode: 'tunnel',
  elementsSubMode: loadStoredElementsSubMode(),
  hogwartsHouseOverride: 'auto',
  hogwartsSortNonce: 0,
  particleDensity: 1,
  colorLock: false,
  beatSync: true,
  topBarThemes: loadStoredTopBarThemes(),
  visualizerPresets: loadStoredPresets(),
  likedTrackIds: loadStoredLikes(),
  palette: INITIAL_PALETTE,
  vibe: INITIAL_VIBE,
  autoMatchVisualizer: false,
  settings: {
    ...DEFAULT_CLIENT_SETTINGS,
    showStartupAnimation: loadStoredStartupAnimation(),
  },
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

  setRoute: (route) =>
    set((s) => ({
      route,
      lastNonSettingsRoute: route !== 'settings' ? route : s.lastNonSettingsRoute,
    })),

  setVisualizer: (visualizer) => set({ visualizer }),

  setHudVisible: (hudVisible) => {
    if (get().hudVisible === hudVisible) return;
    set({ hudVisible });
  },

  setQueueOpen: (queueOpen) => set({ queueOpen }),

  setSearchOpen: (searchOpen) => set({ searchOpen }),

  setMiniPlayer: (miniPlayer) => set({ miniPlayer }),

  setLyricOffsetMs: (lyricOffsetMs) => {
    const normalized = normalizeLyricOffsetMs(lyricOffsetMs);
    try {
      localStorage.setItem(STORAGE_LYRIC_OFFSET_KEY, String(normalized));
    } catch {
      // Keep the in-memory adjustment when browser storage is unavailable.
    }
    set({ lyricOffsetMs: normalized });
  },

  setStarFormationOverride: (starFormationOverride) => set({ starFormationOverride }),
  setPartyStageMode: (partyStageMode) => set({ partyStageMode }),
  setElementsSubMode: (elementsSubMode) => {
    try {
      localStorage.setItem(STORAGE_ELEMENTS_SUBMODE_KEY, elementsSubMode);
    } catch {
      // Ignore storage restrictions
    }
    set({ elementsSubMode });
  },

  setHogwartsHouseOverride: (hogwartsHouseOverride) => set({ hogwartsHouseOverride }),

  rerollHogwartsHouse: () =>
    set((s) => ({
      hogwartsHouseOverride: 'auto',
      hogwartsSortNonce: s.hogwartsSortNonce + 1,
    })),

  setParticleDensity: (particleDensity) =>
    set({ particleDensity: Math.max(0.5, Math.min(1.5, particleDensity)) }),

  setColorLock: (colorLock) => {
    if (colorLock) {
      paletteRequestToken++;
      set({ colorLock: true });
      return;
    }
    set({ colorLock: false });
    const art = get().playback.track?.albumArtUrl || '';
    void get().refreshPaletteForArtwork(art);
  },

  setBeatSync: (beatSync) => set({ beatSync }),

  toggleTopBarTheme: (mode) => {
    const cur = get().topBarThemes;
    const exists = cur.includes(mode);
    if (exists && cur.length <= 1) return; // Always keep at least 1 theme in the upper bar
    if (!exists && cur.length >= MAX_TOP_BAR_THEMES) return; // Cap at MAX_TOP_BAR_THEMES themes
    const next = exists ? cur.filter((m) => m !== mode) : [...cur, mode];
    saveStoredTopBarThemes(next);
    set({ topBarThemes: next });
  },

  moveTopBarTheme: (mode, direction) => {
    const cur = [...get().topBarThemes];
    const idx = cur.indexOf(mode);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= cur.length) return;
    [cur[idx], cur[target]] = [cur[target], cur[idx]];
    saveStoredTopBarThemes(cur);
    set({ topBarThemes: cur });
  },

  resetTopBarThemes: () => {
    saveStoredTopBarThemes(DEFAULT_TOP_BAR_THEMES);
    set({ topBarThemes: DEFAULT_TOP_BAR_THEMES });
  },

  saveVisualizerPreset: (name) => {
    const s = get();
    const preset: VisualizerPreset = {
      id: `preset-${Date.now()}`,
      name: name.trim() || `Preset ${s.visualizerPresets.length + 1}`,
      mode: s.visualizer,
      starFormation: s.starFormationOverride,
      particleDensity: s.particleDensity,
      colorLock: s.colorLock,
      themePreset: s.settings.themePreset,
      animationIntensity: s.settings.animationIntensity,
      hogwartsHouse: s.hogwartsHouseOverride,
    };
    const next = [...s.visualizerPresets, preset];
    saveStoredPresets(next);
    set({ visualizerPresets: next });
    return preset;
  },

  applyVisualizerPreset: (id) => {
    const preset = get().visualizerPresets.find((p) => p.id === id);
    if (!preset) return;
    set({
      visualizer: preset.mode,
      starFormationOverride: preset.starFormation,
      hogwartsHouseOverride: preset.hogwartsHouse ?? 'auto',
      particleDensity: preset.particleDensity,
      colorLock: false,
    });
    void (async () => {
      await get().updateSettings({
        themePreset: preset.themePreset,
        animationIntensity: preset.animationIntensity,
      });
      if (preset.colorLock) {
        paletteRequestToken++;
        set({ colorLock: true });
      }
    })();
  },

  deleteVisualizerPreset: (id) => {
    const next = get().visualizerPresets.filter((p) => p.id !== id);
    saveStoredPresets(next);
    set({ visualizerPresets: next });
  },

  enqueueTrack: (trackId) => {
    const cur = get().activeQueueTrackIds ?? [];
    if (cur.includes(trackId)) return;
    set({ activeQueueTrackIds: [...cur, trackId] });
  },

  moveTrackInPlaylist: (playlistId, fromIndex, toIndex) => {
    const next = get().playlists.map((p) => {
      if (p.id !== playlistId) return p;
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= p.trackIds.length ||
        toIndex >= p.trackIds.length ||
        fromIndex === toIndex
      ) {
        return p;
      }
      const copy = [...p.trackIds];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return { ...p, trackIds: copy };
    });
    saveStoredCustomPlaylists(next);
    set({ playlists: next });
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

  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

  toggleSidebarCollapsed: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  createPlaylist: (name, description, trackIds) => {
    const created: CleflyricPlaylist = {
      id: `pl-custom-${Date.now()}`,
      name: name.trim() || 'Untitled Mix',
      description: description.trim() || 'Custom CLEFLYRIC mix',
      trackIds,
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

  registerTracks: (tracks) => {
    if (tracks.length === 0) return;
    const next = { ...get().knownTracks };
    let changed = false;
    for (const t of tracks) {
      if (t && t.id && !next[t.id]) {
        next[t.id] = t;
        changed = true;
      } else if (t && t.id) {
        next[t.id] = t;
      }
    }
    if (changed || tracks.length > 0) set({ knownTracks: next });
  },

  setSpotifyPlaylists: (items) => {
    const existingById = new Map(get().playlists.map((p) => [p.id, p]));
    const custom = get().playlists.filter((p) => p.isCustom);
    const mapped: CleflyricPlaylist[] = items.map((sp) => ({
      id: sp.id,
      name: sp.name,
      description: sp.description || `By ${sp.ownerName}`,
      trackIds: existingById.get(sp.id)?.trackIds ?? [],
      spotifyUri: sp.uri,
      imageUrl: sp.imageUrl,
      ownerName: sp.ownerName,
      totalTracks: sp.totalTracks,
    }));
    const merged = [...mapped, ...custom];
    const currentSelected = get().selectedPlaylistId;
    set({
      playlists: merged,
      selectedPlaylistId:
        merged.some((p) => p.id === currentSelected) || currentSelected === '__favorites__'
          ? currentSelected
          : (merged[0]?.id ?? ''),
    });
  },

  setPlaylistTrackIds: (playlistId, trackIds) => {
    const next = get().playlists.map((p) =>
      p.id === playlistId ? { ...p, trackIds } : p
    );
    set({ playlists: next });
  },

  setPlayback: (playback) => {
    const prev = get().playback;
    const prevId = prev.track?.id;
    const nextId = playback.track?.id;
    if (playback.track) {
      get().registerTracks([playback.track]);
    }

    const isMateriallyUnchanged =
      prevId === nextId &&
      prev.track?.albumArtUrl === playback.track?.albumArtUrl &&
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

    const artChanged = prev.track?.albumArtUrl !== playback.track?.albumArtUrl;
    set({
      playback,
      ...(typeof playback.shuffleState === 'boolean' ? { shuffleOn: playback.shuffleState } : {}),
      ...(playback.repeatState ? { repeatState: playback.repeatState } : {}),
    });
    if (playback.track && (nextId !== prevId || artChanged)) {
      void get().refreshPaletteForArtwork(playback.track.albumArtUrl || '');
    }
  },

  setActiveProvider: (activeProvider) => set({ activeProvider }),

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  setYtMusicStatus: (ytMusicStatus) => set({ ytMusicStatus }),

  setWindowState: (windowState) => set({ windowState }),

  loadSettings: async () => {
    const api = getElectronAPI();
    if (!api) {
      const art = get().playback.track?.albumArtUrl || '';
      void get().refreshPaletteForArtwork(art);
      return;
    }
    const rawSettings = await api.settings.get();
    const defaultVisualizer =
      (rawSettings.defaultVisualizer as string) === 'crt-code'
        ? ('code-ide' as VisualizerMode)
        : rawSettings.defaultVisualizer;
    const settings = {
      ...rawSettings,
      defaultVisualizer,
      showStartupAnimation:
        typeof rawSettings.showStartupAnimation === 'boolean'
          ? rawSettings.showStartupAnimation
          : loadStoredStartupAnimation(),
    };
    saveStoredStartupAnimation(settings.showStartupAnimation);
    set({ settings, visualizer: settings.defaultVisualizer });
    const art = get().playback.track?.albumArtUrl || '';
    void get().refreshPaletteForArtwork(art);
  },

  updateSettings: async (partial, options) => {
    const api = getElectronAPI();
    const persist = options?.persist !== false;
    const optimistic = { ...get().settings, ...partial };
    if (typeof partial.showStartupAnimation === 'boolean') {
      saveStoredStartupAnimation(partial.showStartupAnimation);
    }
    set({ settings: optimistic });
    if (api && persist) {
      const saved = await api.settings.update(partial);
      const nextStartup =
        typeof saved.showStartupAnimation === 'boolean'
          ? saved.showStartupAnimation
          : typeof partial.showStartupAnimation === 'boolean'
            ? partial.showStartupAnimation
            : get().settings.showStartupAnimation;
      saveStoredStartupAnimation(nextStartup);
      set({ settings: { ...saved, showStartupAnimation: nextStartup } });
    }
    if (partial.themePreset) {
      if (get().colorLock) {
        set({ colorLock: false });
      }
      const art = get().playback.track?.albumArtUrl || '';
      await get().refreshPaletteForArtwork(art);
    }
  },

  refreshPaletteForArtwork: async (artUrl) => {
    if (get().colorLock) return;
    const requestToken = ++paletteRequestToken;
    const preset = get().settings.themePreset;
    const basePalette = await extractPaletteFromArtwork(artUrl, preset);
    if (requestToken !== paletteRequestToken || get().colorLock) return;
    const vibe = deriveSongVibe(get().playback.track, basePalette, preset);
    const palette = preset === 'auto' && vibe.moodPalette ? vibe.moodPalette : basePalette;
    applyPaletteCssVars(palette, vibe);
    set({ palette, vibe });
    if (get().autoMatchVisualizer && get().visualizer !== 'lyrics') {
      set({ visualizer: vibe.suggestedVisualizer });
    }
  },
}));

export function selectShouldHideFullscreenHud(s: CleflyricStoreState): boolean {
  if (!s.windowState.isFullScreen) return false;
  if (s.searchOpen || s.queueOpen) return false;
  if (s.settings.autoHideHudInFullscreen) {
    return !s.hudVisible;
  }
  return s.settings.hideControlsInFullscreen;
}
