"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    window: {
        minimize: () => electron_1.ipcRenderer.invoke('window:minimize'),
        maximizeToggle: () => electron_1.ipcRenderer.invoke('window:maximize-toggle'),
        close: () => electron_1.ipcRenderer.invoke('window:close'),
        setFullScreen: (flag) => electron_1.ipcRenderer.invoke('window:set-fullscreen', flag),
        getState: () => electron_1.ipcRenderer.invoke('window:get-state'),
        onStateChange: (callback) => {
            const listener = (_event, state) => callback(state);
            electron_1.ipcRenderer.on('window:state-changed', listener);
            return () => electron_1.ipcRenderer.removeListener('window:state-changed', listener);
        },
        onShortcutAction: (callback) => {
            const listener = (_event, action) => callback(action);
            electron_1.ipcRenderer.on('cleflyric:shortcut-action', listener);
            return () => electron_1.ipcRenderer.removeListener('cleflyric:shortcut-action', listener);
        },
    },
    spotify: {
        getStatus: () => electron_1.ipcRenderer.invoke('spotify:get-status'),
        connect: (customClientId) => electron_1.ipcRenderer.invoke('spotify:connect', customClientId),
        disconnect: () => electron_1.ipcRenderer.invoke('spotify:disconnect'),
        getCurrentPlayback: () => electron_1.ipcRenderer.invoke('spotify:get-current-playback'),
        getRecentlyPlayed: (limit = 20) => electron_1.ipcRenderer.invoke('spotify:get-recently-played', limit),
        getPlaylists: (limit = 25) => electron_1.ipcRenderer.invoke('spotify:get-playlists', limit),
        getPlaylistTracks: (playlistId, limit = 50) => electron_1.ipcRenderer.invoke('spotify:get-playlist-tracks', playlistId, limit),
        controlPlayback: (action, value, uri) => electron_1.ipcRenderer.invoke('spotify:control-playback', action, value, uri),
    },
    ytmusic: {
        getStatus: () => electron_1.ipcRenderer.invoke('ytmusic:get-status'),
        connect: () => electron_1.ipcRenderer.invoke('ytmusic:connect'),
        openPlayer: () => electron_1.ipcRenderer.invoke('ytmusic:open-player'),
        hidePlayer: () => electron_1.ipcRenderer.invoke('ytmusic:hide-player'),
        disconnect: () => electron_1.ipcRenderer.invoke('ytmusic:disconnect'),
        getCurrentPlayback: () => electron_1.ipcRenderer.invoke('ytmusic:get-current-playback'),
        getRecentlyPlayed: (limit = 20) => electron_1.ipcRenderer.invoke('ytmusic:get-recently-played', limit),
        controlPlayback: (action, value, uri) => electron_1.ipcRenderer.invoke('ytmusic:control-playback', action, value, uri),
    },
    lyrics: {
        fetchForTrack: (params) => electron_1.ipcRenderer.invoke('lyrics:fetch', params),
    },
    settings: {
        get: () => electron_1.ipcRenderer.invoke('settings:get'),
        update: (partial) => electron_1.ipcRenderer.invoke('settings:update', partial),
    },
    dj: {
        searchTracks: (query) => electron_1.ipcRenderer.invoke('dj:search-tracks', query),
        resolveTrackAudio: (title, artist) => electron_1.ipcRenderer.invoke('dj:resolve-track-audio', title, artist),
        fetchAudioBytes: (url) => electron_1.ipcRenderer.invoke('dj:fetch-audio-bytes', url),
    },
    system: {
        fetchImageDataUrl: (url) => electron_1.ipcRenderer.invoke('system:fetch-image-data-url', url),
        openExternal: (url) => electron_1.ipcRenderer.invoke('system:open-external', url),
        checkForUpdates: () => electron_1.ipcRenderer.invoke('system:check-updates'),
    },
};
electron_1.contextBridge.exposeInMainWorld('cleflyric', api);
