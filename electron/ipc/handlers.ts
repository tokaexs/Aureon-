import { app, BrowserWindow, ipcMain, IpcMainInvokeEvent, shell } from 'electron';
import { getWindowState, setAppFullscreen } from '../services/fullscreen';
import {
  fetchAudioBytes,
  fetchImageDataUrl,
  resolveTrackAudio,
  searchDjTracks,
} from '../services/djAudio';
import { fetchLyricsForTrack } from '../services/lyrics';
import {
  controlPlayback,
  disconnectSpotify,
  getConnectionStatus,
  getCurrentPlayback,
  getPlaylistTracks,
  getRecentlyPlayed,
  getUserPlaylists,
  startSpotifyOAuth,
} from '../services/spotify';
import { launchSpotifyInBackground } from '../services/spotifyCompanion';
import {
  connectYtMusic,
  controlYtMusicPlayback,
  disconnectYtMusic,
  getYtMusicPlayback,
  getYtMusicRecentlyPlayed,
  getYtMusicStatus,
  hideYtMusicPlayer,
  openYtMusicPlayer,
} from '../services/ytmusic';
import { loadSettings, saveSettings, StoredSettings } from '../services/store';

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url || '';
  const isDevLocalhost = url.startsWith('http://localhost:5173');
  const isFile = url.startsWith('file://');
  if (!isDevLocalhost && !isFile) {
    throw new Error(`Untrusted IPC sender: ${url}`);
  }
}

export function getWindowStatePayload(win: BrowserWindow | null) {
  return getWindowState(win);
}

export function registerIpcHandlers(getMainWindow: () => BrowserWindow | null): void {
  // Window controls
  ipcMain.handle('window:minimize', (event) => {
    assertTrustedSender(event);
    getMainWindow()?.minimize();
  });

  ipcMain.handle('window:maximize-toggle', (event) => {
    assertTrustedSender(event);
    const win = getMainWindow();
    if (!win) return;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.handle('window:close', (event) => {
    assertTrustedSender(event);
    getMainWindow()?.close();
  });

  ipcMain.handle('window:set-fullscreen', (event, flag: unknown) => {
    assertTrustedSender(event);
    if (typeof flag !== 'boolean') {
      throw new Error('Invalid fullscreen flag');
    }
    const win = getMainWindow();
    if (!win) return false;
    return setAppFullscreen(win, flag);
  });

  ipcMain.handle('window:get-state', (event) => {
    assertTrustedSender(event);
    return getWindowStatePayload(getMainWindow());
  });

  // Spotify Auth & API
  ipcMain.handle('spotify:get-status', async (event) => {
    assertTrustedSender(event);
    return getConnectionStatus();
  });

  ipcMain.handle('spotify:connect', async (event, customClientId?: unknown) => {
    assertTrustedSender(event);
    const id = typeof customClientId === 'string' ? customClientId : undefined;
    return startSpotifyOAuth(id);
  });

  ipcMain.handle('spotify:disconnect', async (event) => {
    assertTrustedSender(event);
    return disconnectSpotify();
  });

  ipcMain.handle('spotify:get-current-playback', async (event) => {
    assertTrustedSender(event);
    return getCurrentPlayback();
  });

  ipcMain.handle('spotify:get-recently-played', async (event, limit?: unknown) => {
    assertTrustedSender(event);
    const safeLimit = typeof limit === 'number' ? limit : 20;
    return getRecentlyPlayed(safeLimit);
  });

  ipcMain.handle('spotify:get-playlists', async (event, limit?: unknown) => {
    assertTrustedSender(event);
    const safeLimit = typeof limit === 'number' ? limit : 25;
    return getUserPlaylists(safeLimit);
  });

  ipcMain.handle('spotify:get-playlist-tracks', async (event, playlistId: unknown, limit?: unknown) => {
    assertTrustedSender(event);
    if (typeof playlistId !== 'string' || !playlistId.trim()) return [];
    const safeLimit = typeof limit === 'number' ? limit : 50;
    return getPlaylistTracks(playlistId.trim(), safeLimit);
  });

  ipcMain.handle(
    'spotify:control-playback',
    async (event, action: unknown, value?: unknown, uri?: unknown) => {
      assertTrustedSender(event);
      const validActions = ['play', 'pause', 'next', 'previous', 'seek', 'volume', 'shuffle', 'repeat'] as const;
      if (typeof action !== 'string' || !validActions.includes(action as (typeof validActions)[number])) {
        return { ok: false, error: 'Invalid playback action.' };
      }
      const numVal = typeof value === 'number' ? value : undefined;
      const strUri = typeof uri === 'string' ? uri : undefined;
      return controlPlayback(action as (typeof validActions)[number], numVal, strUri);
    }
  );

  // YouTube Music Embedded Player
  ipcMain.handle('ytmusic:get-status', async (event) => {
    assertTrustedSender(event);
    return getYtMusicStatus();
  });

  ipcMain.handle('ytmusic:connect', async (event) => {
    assertTrustedSender(event);
    return connectYtMusic();
  });

  ipcMain.handle('ytmusic:open-player', async (event) => {
    assertTrustedSender(event);
    return openYtMusicPlayer();
  });

  ipcMain.handle('ytmusic:hide-player', async (event) => {
    assertTrustedSender(event);
    return hideYtMusicPlayer();
  });

  ipcMain.handle('ytmusic:disconnect', async (event) => {
    assertTrustedSender(event);
    return disconnectYtMusic();
  });

  ipcMain.handle('ytmusic:get-current-playback', async (event) => {
    assertTrustedSender(event);
    return getYtMusicPlayback();
  });

  ipcMain.handle('ytmusic:get-recently-played', async (event, limit?: unknown) => {
    assertTrustedSender(event);
    const safeLimit = typeof limit === 'number' ? limit : 20;
    return getYtMusicRecentlyPlayed(safeLimit);
  });

  ipcMain.handle(
    'ytmusic:control-playback',
    async (event, action: unknown, value?: unknown, uri?: unknown) => {
      assertTrustedSender(event);
      const validActions = ['play', 'pause', 'next', 'previous', 'seek', 'volume', 'shuffle', 'repeat'] as const;
      if (typeof action !== 'string' || !validActions.includes(action as (typeof validActions)[number])) {
        return { ok: false, error: 'Invalid playback action.' };
      }
      const numVal = typeof value === 'number' ? value : undefined;
      const strUri = typeof uri === 'string' ? uri : undefined;
      return controlYtMusicPlayback(action as (typeof validActions)[number], numVal, strUri);
    }
  );

  // Lyrics
  ipcMain.handle('lyrics:fetch', async (event, params: unknown) => {
    assertTrustedSender(event);
    if (!params || typeof params !== 'object') {
      throw new Error('Invalid lyrics parameters');
    }
    const p = params as Record<string, unknown>;
    return fetchLyricsForTrack({
      trackId: String(p.trackId || ''),
      title: String(p.title || ''),
      artist: String(p.artist || ''),
      album: typeof p.album === 'string' ? p.album : undefined,
      durationMs: typeof p.durationMs === 'number' ? p.durationMs : 0,
      isDemo: Boolean(p.isDemo),
    });
  });

  // Settings
  ipcMain.handle('settings:get', (event) => {
    assertTrustedSender(event);
    return loadSettings();
  });

  ipcMain.handle('settings:update', (event, partial: unknown) => {
    assertTrustedSender(event);
    if (!partial || typeof partial !== 'object') {
      throw new Error('Invalid settings payload');
    }
    const payload = partial as Partial<StoredSettings>;
    const saved = saveSettings(payload);
    if (payload.autoManageSpotify === true) {
      void launchSpotifyInBackground(getMainWindow);
    }
    return saved;
  });

  // DJ Dual-Deck Audio Proxy
  ipcMain.handle('dj:search-tracks', async (event, query?: unknown) => {
    assertTrustedSender(event);
    return searchDjTracks(String(query || ''));
  });

  ipcMain.handle('dj:resolve-track-audio', async (event, title?: unknown, artist?: unknown) => {
    assertTrustedSender(event);
    return resolveTrackAudio(String(title || ''), String(artist || ''));
  });

  ipcMain.handle('dj:fetch-audio-bytes', async (event, url?: unknown) => {
    assertTrustedSender(event);
    return fetchAudioBytes(String(url || ''));
  });

  // System
  ipcMain.handle('system:fetch-image-data-url', async (event, url?: unknown) => {
    assertTrustedSender(event);
    return fetchImageDataUrl(String(url || ''));
  });

  ipcMain.handle('system:open-external', async (event, rawUrl: unknown) => {
    assertTrustedSender(event);
    if (typeof rawUrl !== 'string') return;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        await shell.openExternal(parsed.toString());
      }
    } catch {
      // Ignore malformed URLs
    }
  });

  ipcMain.handle('system:check-updates', async (event) => {
    assertTrustedSender(event);
    return {
      available: false,
      currentVersion: app.getVersion(),
      message:
        'You are running the latest version. Auto-updates activate automatically when a release feed is configured in electron-builder.',
    };
  });
}
