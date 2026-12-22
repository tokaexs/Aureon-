import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

const api = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('window:maximize-toggle'),
    close: () => ipcRenderer.invoke('window:close'),
    setFullScreen: (flag: boolean) => ipcRenderer.invoke('window:set-fullscreen', flag),
    getState: () => ipcRenderer.invoke('window:get-state'),
    onStateChange: (callback: (state: unknown) => void) => {
      const listener = (_event: IpcRendererEvent, state: unknown) => callback(state);
      ipcRenderer.on('window:state-changed', listener);
      return () => ipcRenderer.removeListener('window:state-changed', listener);
    },
    onShortcutAction: (callback: (action: string) => void) => {
      const listener = (_event: IpcRendererEvent, action: string) => callback(action);
      ipcRenderer.on('cleflyric:shortcut-action', listener);
      return () => ipcRenderer.removeListener('cleflyric:shortcut-action', listener);
    },
  },
  spotify: {
    getStatus: () => ipcRenderer.invoke('spotify:get-status'),
    connect: (customClientId?: string) => ipcRenderer.invoke('spotify:connect', customClientId),
    disconnect: () => ipcRenderer.invoke('spotify:disconnect'),
    getCurrentPlayback: () => ipcRenderer.invoke('spotify:get-current-playback'),
    getRecentlyPlayed: (limit = 20) => ipcRenderer.invoke('spotify:get-recently-played', limit),
    getPlaylists: (limit = 25) => ipcRenderer.invoke('spotify:get-playlists', limit),
    getPlaylistTracks: (playlistId: string, limit = 50) =>
      ipcRenderer.invoke('spotify:get-playlist-tracks', playlistId, limit),
    controlPlayback: (
      action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume' | 'shuffle' | 'repeat',
      value?: number,
      uri?: string
    ) => ipcRenderer.invoke('spotify:control-playback', action, value, uri),
  },
  ytmusic: {
    getStatus: () => ipcRenderer.invoke('ytmusic:get-status'),
    connect: () => ipcRenderer.invoke('ytmusic:connect'),
    openPlayer: () => ipcRenderer.invoke('ytmusic:open-player'),
    hidePlayer: () => ipcRenderer.invoke('ytmusic:hide-player'),
    disconnect: () => ipcRenderer.invoke('ytmusic:disconnect'),
    getCurrentPlayback: () => ipcRenderer.invoke('ytmusic:get-current-playback'),
    getRecentlyPlayed: (limit = 20) => ipcRenderer.invoke('ytmusic:get-recently-played', limit),
    controlPlayback: (
      action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume' | 'shuffle' | 'repeat',
      value?: number,
      uri?: string
    ) => ipcRenderer.invoke('ytmusic:control-playback', action, value, uri),
  },
  lyrics: {
    fetchForTrack: (params: {
      trackId: string;
      title: string;
      artist: string;
      album?: string;
      durationMs: number;
      isDemo?: boolean;
    }) => ipcRenderer.invoke('lyrics:fetch', params),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (partial: Record<string, unknown>) => ipcRenderer.invoke('settings:update', partial),
  },
  dj: {
    searchTracks: (query: string) => ipcRenderer.invoke('dj:search-tracks', query),
    resolveTrackAudio: (title: string, artist: string) =>
      ipcRenderer.invoke('dj:resolve-track-audio', title, artist),
    fetchAudioBytes: (url: string) => ipcRenderer.invoke('dj:fetch-audio-bytes', url),
  },
  system: {
    fetchImageDataUrl: (url: string) => ipcRenderer.invoke('system:fetch-image-data-url', url),
    openExternal: (url: string) => ipcRenderer.invoke('system:open-external', url),
    checkForUpdates: () => ipcRenderer.invoke('system:check-updates'),
  },
};

contextBridge.exposeInMainWorld('cleflyric', api);
