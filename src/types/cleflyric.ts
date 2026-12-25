export type VisualizerMode =
  | 'ambient'
  | 'party'
  | 'lyrics'
  | 'universe'
  | 'star'
  | 'particle-dissolve'
  | 'watercolor'
  | 'scrapbook'
  | 'kinetic-flow'
  | 'glyph-motion'
  | 'neon-cards'
  | 'desktop-editorial'
  | 'studio-ui'
  | 'code-ide'
  | 'orbit-kinetic'
  | 'dj'
  | 'constellation-wave'
  | 'plasma-wave'
  | 'doom'
  | 'lyric-cover'
  | 'hogwarts'
  | 'periodic-table'
  | 'nucleosynthesis';

export type HogwartsHouseId = 'gryffindor' | 'slytherin' | 'ravenclaw' | 'hufflepuff';
export type HogwartsHouseOverride = 'auto' | HogwartsHouseId;
export type ElementsSubMode = 'quantum-reactor' | 'constellation-bond';

export type MusicProvider = 'spotify' | 'ytmusic';

export type ScreenRoute =
  | 'welcome'
  | 'connect'
  | 'now-playing'
  | 'visualizers'
  | 'lyrics'
  | 'playlists'
  | 'recently-played'
  | 'settings';

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  description: string;
  uri: string;
  imageUrl: string;
  totalTracks: number;
  ownerName: string;
}

export interface CleflyricPlaylist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  isCustom?: boolean;
  spotifyUri?: string;
  imageUrl?: string;
  ownerName?: string;
  totalTracks?: number;
}

export type ThemePreset =
  | 'auto'
  | 'dynamic'
  | 'red-black'
  | 'party-prism'
  | 'crimson-noir'
  | 'watercolor-classic'
  | 'midnight-violet'
  | 'deep-obsidian'
  | 'aurora-blue';

export type StarFormationOverride = 'auto' | 'cascade' | 'orbit' | 'ascent' | 'spiral';

export interface VisualizerPreset {
  id: string;
  name: string;
  mode: VisualizerMode;
  starFormation: StarFormationOverride;
  particleDensity: number;
  colorLock: boolean;
  themePreset: ThemePreset;
  animationIntensity: number;
  hogwartsHouse?: HogwartsHouseOverride;
}

export type PerformanceMode = 'high' | 'balanced' | 'low';

export type AmbientLineStyle = 'mist' | 'led' | 'hybrid';
export type AmbientLineVisibility = 'fullscreen' | 'always' | 'off';
export type AmbientLineColorMode = 'song' | 'theme' | 'white';

export interface ArtworkPalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  glow: string;
}

export interface TrackMetadata {
  id: string;
  uri: string;
  title: string;
  artist: string;
  artists: string[];
  album: string;
  albumArtUrl: string;
  durationMs: number;
  explicit: boolean;
  popularity?: number;
  releaseDate?: string;
  externalUrl?: string;
  /** Optional tempo/energy hint used only for mock/demo or licensed metadata */
  visualEnergyHint?: number;
}

export interface PlaybackDevice {
  id: string | null;
  name: string;
  type: string;
  isActive: boolean;
  volumePercent: number | null;
}

export interface PlaybackState {
  isPlaying: boolean;
  progressMs: number;
  timestamp: number;
  track: TrackMetadata | null;
  device: PlaybackDevice | null;
  hasActiveDevice: boolean;
  isDemoMode: boolean;
  shuffleState?: boolean;
  repeatState?: 'off' | 'track' | 'context';
  error?: string | null;
}

export interface RecentlyPlayedItem {
  id: string;
  playedAt: string;
  track: TrackMetadata;
}

export interface SpotifyUserProfile {
  id: string;
  displayName: string;
  email?: string;
  product?: string;
  avatarUrl?: string;
}

export interface SpotifyConnectionStatus {
  connected: boolean;
  hasClientId: boolean;
  clientIdSource: 'env' | 'settings' | 'none';
  user: SpotifyUserProfile | null;
  expiresAt: number | null;
  error: string | null;
}

export interface YtMusicConnectionStatus {
  connected: boolean;
  isOpen: boolean;
  signedIn: boolean;
  accountName: string | null;
  avatarUrl: string | null;
  error: string | null;
}

export interface LyricLine {
  timeMs: number | null;
  text: string;
}

export interface LyricsResult {
  trackId: string;
  title: string;
  artist: string;
  source: 'licensed-api' | 'mock-demo' | 'unavailable';
  providerName: string;
  isSynced: boolean;
  lines: LyricLine[];
  notice?: string;
}

export interface CleflyricSettings {
  themePreset: ThemePreset;
  defaultVisualizer: VisualizerMode;
  animationIntensity: number; // 0.25 to 1.5
  performanceMode: PerformanceMode;
  reducedMotion: boolean;
  autoHideHudInFullscreen: boolean;
  hideControlsInFullscreen: boolean;
  spanAllMonitors: boolean;
  metadataReactivity: 'dynamic' | 'calm';
  spotifyClientId: string;
  autoManageSpotify: boolean;
  lyricsProviderUrl: string;
  enableLicensedLyrics: boolean;
  ambientLineVisibility: AmbientLineVisibility;
  ambientLineStyle: AmbientLineStyle;
  ambientLineThickness: number; // 1 to 24 px
  ambientLineIntensity: number; // 0.25 to 1.5
  ambientLineGlow: number; // 0 to 1.5
  ambientLineFlow: boolean;
  ambientLineColorMode: AmbientLineColorMode;
  ambientLineFlowSpeed: number; // 0.2 to 2.5
  ambientLineBeatSync: boolean;
  showStartupAnimation: boolean;
}

export interface WindowStateInfo {
  isMaximized: boolean;
  isFullScreen: boolean;
  isSpanningMonitors?: boolean;
  displayCount?: number;
  primaryDisplayInset?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  };
  platform: 'darwin' | 'win32' | 'linux' | string;
  appVersion: string;
}

export interface DjTrackCandidate {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArtUrl: string;
  durationMs: number;
  previewUrl: string;
  source: 'itunes' | 'deezer';
}

export interface CleflyricElectronAPI {
  window: {
    minimize: () => Promise<void>;
    maximizeToggle: () => Promise<void>;
    close: () => Promise<void>;
    setFullScreen: (flag: boolean) => Promise<boolean>;
    getState: () => Promise<WindowStateInfo>;
    onStateChange: (callback: (state: WindowStateInfo) => void) => () => void;
    onShortcutAction: (callback: (action: string) => void) => () => void;
  };
  spotify: {
    getStatus: () => Promise<SpotifyConnectionStatus>;
    connect: (customClientId?: string) => Promise<SpotifyConnectionStatus>;
    disconnect: () => Promise<SpotifyConnectionStatus>;
    getCurrentPlayback: () => Promise<PlaybackState>;
    getRecentlyPlayed: (limit?: number) => Promise<RecentlyPlayedItem[]>;
    getPlaylists: (limit?: number) => Promise<SpotifyPlaylistSummary[]>;
    getPlaylistTracks: (playlistId: string, limit?: number) => Promise<TrackMetadata[]>;
    controlPlayback: (
      action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume' | 'shuffle' | 'repeat',
      value?: number,
      uri?: string
    ) => Promise<{ ok: boolean; error?: string }>;
  };
  ytmusic: {
    getStatus: () => Promise<YtMusicConnectionStatus>;
    connect: () => Promise<YtMusicConnectionStatus>;
    openPlayer: () => Promise<YtMusicConnectionStatus>;
    hidePlayer: () => Promise<YtMusicConnectionStatus>;
    disconnect: () => Promise<YtMusicConnectionStatus>;
    getCurrentPlayback: () => Promise<PlaybackState>;
    getRecentlyPlayed: (limit?: number) => Promise<RecentlyPlayedItem[]>;
    getPlaylists: (limit?: number) => Promise<SpotifyPlaylistSummary[]>;
    getPlaylistTracks: (playlistId: string, limit?: number) => Promise<TrackMetadata[]>;
    controlPlayback: (
      action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume' | 'shuffle' | 'repeat',
      value?: number,
      uri?: string
    ) => Promise<{ ok: boolean; error?: string }>;
  };
  lyrics: {
    fetchForTrack: (params: {
      trackId: string;
      title: string;
      artist: string;
      album?: string;
      durationMs: number;
      isDemo?: boolean;
    }) => Promise<LyricsResult>;
  };
  settings: {
    get: () => Promise<CleflyricSettings>;
    update: (partial: Partial<CleflyricSettings>) => Promise<CleflyricSettings>;
  };
  dj: {
    searchTracks: (query: string) => Promise<DjTrackCandidate[]>;
    resolveTrackAudio: (title: string, artist: string) => Promise<DjTrackCandidate | null>;
    fetchAudioBytes: (
      url: string
    ) => Promise<{ ok: boolean; bytes?: Uint8Array; mimeType?: string; error?: string }>;
  };
  system: {
    fetchImageDataUrl: (url: string) => Promise<{ ok: boolean; dataUrl?: string; error?: string }>;
    openExternal: (url: string) => Promise<void>;
    checkForUpdates: () => Promise<{ available: boolean; currentVersion: string; message: string }>;
  };
}
