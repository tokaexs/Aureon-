"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getWindowStatePayload = getWindowStatePayload;
exports.registerIpcHandlers = registerIpcHandlers;
const electron_1 = require("electron");
const fullscreen_1 = require("../services/fullscreen");
const djAudio_1 = require("../services/djAudio");
const lyrics_1 = require("../services/lyrics");
const spotify_1 = require("../services/spotify");
const spotifyCompanion_1 = require("../services/spotifyCompanion");
const ytmusic_1 = require("../services/ytmusic");
const store_1 = require("../services/store");
function assertTrustedSender(event) {
    const url = event.senderFrame?.url || '';
    const isDevLocalhost = url.startsWith('http://localhost:5173');
    const isFile = url.startsWith('file://');
    if (!isDevLocalhost && !isFile) {
        throw new Error(`Untrusted IPC sender: ${url}`);
    }
}
function getWindowStatePayload(win) {
    return (0, fullscreen_1.getWindowState)(win);
}
function registerIpcHandlers(getMainWindow) {
    // Window controls
    electron_1.ipcMain.handle('window:minimize', (event) => {
        assertTrustedSender(event);
        getMainWindow()?.minimize();
    });
    electron_1.ipcMain.handle('window:maximize-toggle', (event) => {
        assertTrustedSender(event);
        const win = getMainWindow();
        if (!win)
            return;
        if (win.isMaximized()) {
            win.unmaximize();
        }
        else {
            win.maximize();
        }
    });
    electron_1.ipcMain.handle('window:close', (event) => {
        assertTrustedSender(event);
        getMainWindow()?.close();
    });
    electron_1.ipcMain.handle('window:set-fullscreen', (event, flag) => {
        assertTrustedSender(event);
        if (typeof flag !== 'boolean') {
            throw new Error('Invalid fullscreen flag');
        }
        const win = getMainWindow();
        if (!win)
            return false;
        return (0, fullscreen_1.setAppFullscreen)(win, flag);
    });
    electron_1.ipcMain.handle('window:get-state', (event) => {
        assertTrustedSender(event);
        return getWindowStatePayload(getMainWindow());
    });
    // Spotify Auth & API
    electron_1.ipcMain.handle('spotify:get-status', async (event) => {
        assertTrustedSender(event);
        return (0, spotify_1.getConnectionStatus)();
    });
    electron_1.ipcMain.handle('spotify:connect', async (event, customClientId) => {
        assertTrustedSender(event);
        const id = typeof customClientId === 'string' ? customClientId : undefined;
        return (0, spotify_1.startSpotifyOAuth)(id);
    });
    electron_1.ipcMain.handle('spotify:disconnect', async (event) => {
        assertTrustedSender(event);
        return (0, spotify_1.disconnectSpotify)();
    });
    electron_1.ipcMain.handle('spotify:get-current-playback', async (event) => {
        assertTrustedSender(event);
        return (0, spotify_1.getCurrentPlayback)();
    });
    electron_1.ipcMain.handle('spotify:get-recently-played', async (event, limit) => {
        assertTrustedSender(event);
        const safeLimit = typeof limit === 'number' ? limit : 20;
        return (0, spotify_1.getRecentlyPlayed)(safeLimit);
    });
    electron_1.ipcMain.handle('spotify:get-playlists', async (event, limit) => {
        assertTrustedSender(event);
        const safeLimit = typeof limit === 'number' ? limit : 25;
        return (0, spotify_1.getUserPlaylists)(safeLimit);
    });
    electron_1.ipcMain.handle('spotify:get-playlist-tracks', async (event, playlistId, limit) => {
        assertTrustedSender(event);
        if (typeof playlistId !== 'string' || !playlistId.trim())
            return [];
        const safeLimit = typeof limit === 'number' ? limit : 50;
        return (0, spotify_1.getPlaylistTracks)(playlistId.trim(), safeLimit);
    });
    electron_1.ipcMain.handle('spotify:control-playback', async (event, action, value, uri) => {
        assertTrustedSender(event);
        const validActions = ['play', 'pause', 'next', 'previous', 'seek', 'volume', 'shuffle', 'repeat'];
        if (typeof action !== 'string' || !validActions.includes(action)) {
            return { ok: false, error: 'Invalid playback action.' };
        }
        const numVal = typeof value === 'number' ? value : undefined;
        const strUri = typeof uri === 'string' ? uri : undefined;
        return (0, spotify_1.controlPlayback)(action, numVal, strUri);
    });
    // YouTube Music Embedded Player
    electron_1.ipcMain.handle('ytmusic:get-status', async (event) => {
        assertTrustedSender(event);
        return (0, ytmusic_1.getYtMusicStatus)();
    });
    electron_1.ipcMain.handle('ytmusic:connect', async (event) => {
        assertTrustedSender(event);
        return (0, ytmusic_1.connectYtMusic)();
    });
    electron_1.ipcMain.handle('ytmusic:open-player', async (event) => {
        assertTrustedSender(event);
        return (0, ytmusic_1.openYtMusicPlayer)();
    });
    electron_1.ipcMain.handle('ytmusic:hide-player', async (event) => {
        assertTrustedSender(event);
        return (0, ytmusic_1.hideYtMusicPlayer)();
    });
    electron_1.ipcMain.handle('ytmusic:disconnect', async (event) => {
        assertTrustedSender(event);
        return (0, ytmusic_1.disconnectYtMusic)();
    });
    electron_1.ipcMain.handle('ytmusic:get-current-playback', async (event) => {
        assertTrustedSender(event);
        return (0, ytmusic_1.getYtMusicPlayback)();
    });
    electron_1.ipcMain.handle('ytmusic:get-recently-played', async (event, limit) => {
        assertTrustedSender(event);
        const safeLimit = typeof limit === 'number' ? limit : 20;
        return (0, ytmusic_1.getYtMusicRecentlyPlayed)(safeLimit);
    });
    electron_1.ipcMain.handle('ytmusic:control-playback', async (event, action, value, uri) => {
        assertTrustedSender(event);
        const validActions = ['play', 'pause', 'next', 'previous', 'seek', 'volume', 'shuffle', 'repeat'];
        if (typeof action !== 'string' || !validActions.includes(action)) {
            return { ok: false, error: 'Invalid playback action.' };
        }
        const numVal = typeof value === 'number' ? value : undefined;
        const strUri = typeof uri === 'string' ? uri : undefined;
        return (0, ytmusic_1.controlYtMusicPlayback)(action, numVal, strUri);
    });
    // Lyrics
    electron_1.ipcMain.handle('lyrics:fetch', async (event, params) => {
        assertTrustedSender(event);
        if (!params || typeof params !== 'object') {
            throw new Error('Invalid lyrics parameters');
        }
        const p = params;
        return (0, lyrics_1.fetchLyricsForTrack)({
            trackId: String(p.trackId || ''),
            title: String(p.title || ''),
            artist: String(p.artist || ''),
            album: typeof p.album === 'string' ? p.album : undefined,
            durationMs: typeof p.durationMs === 'number' ? p.durationMs : 0,
            isDemo: Boolean(p.isDemo),
        });
    });
    // Settings
    electron_1.ipcMain.handle('settings:get', (event) => {
        assertTrustedSender(event);
        return (0, store_1.loadSettings)();
    });
    electron_1.ipcMain.handle('settings:update', (event, partial) => {
        assertTrustedSender(event);
        if (!partial || typeof partial !== 'object') {
            throw new Error('Invalid settings payload');
        }
        const payload = partial;
        const saved = (0, store_1.saveSettings)(payload);
        if (payload.autoManageSpotify === true) {
            void (0, spotifyCompanion_1.launchSpotifyInBackground)(getMainWindow);
        }
        return saved;
    });
    // DJ Dual-Deck Audio Proxy
    electron_1.ipcMain.handle('dj:search-tracks', async (event, query) => {
        assertTrustedSender(event);
        return (0, djAudio_1.searchDjTracks)(String(query || ''));
    });
    electron_1.ipcMain.handle('dj:resolve-track-audio', async (event, title, artist) => {
        assertTrustedSender(event);
        return (0, djAudio_1.resolveTrackAudio)(String(title || ''), String(artist || ''));
    });
    electron_1.ipcMain.handle('dj:fetch-audio-bytes', async (event, url) => {
        assertTrustedSender(event);
        return (0, djAudio_1.fetchAudioBytes)(String(url || ''));
    });
    // System
    electron_1.ipcMain.handle('system:fetch-image-data-url', async (event, url) => {
        assertTrustedSender(event);
        return (0, djAudio_1.fetchImageDataUrl)(String(url || ''));
    });
    electron_1.ipcMain.handle('system:open-external', async (event, rawUrl) => {
        assertTrustedSender(event);
        if (typeof rawUrl !== 'string')
            return;
        try {
            const parsed = new URL(rawUrl);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                await electron_1.shell.openExternal(parsed.toString());
            }
        }
        catch {
            // Ignore malformed URLs
        }
    });
    electron_1.ipcMain.handle('system:check-updates', async (event) => {
        assertTrustedSender(event);
        return {
            available: false,
            currentVersion: electron_1.app.getVersion(),
            message: 'You are running the latest version. Auto-updates activate automatically when a release feed is configured in electron-builder.',
        };
    });
}
