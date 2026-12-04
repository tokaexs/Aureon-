"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SETTINGS = void 0;
exports.loadSettings = loadSettings;
exports.saveSettings = saveSettings;
exports.saveTokens = saveTokens;
exports.loadTokens = loadTokens;
exports.clearTokens = clearTokens;
const electron_1 = require("electron");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
exports.DEFAULT_SETTINGS = {
    themePreset: 'crimson-noir',
    defaultVisualizer: 'universe',
    animationIntensity: 1.0,
    performanceMode: 'high',
    reducedMotion: false,
    autoHideHudInFullscreen: true,
    hideControlsInFullscreen: true,
    metadataReactivity: 'dynamic',
    spotifyClientId: '',
    lyricsProviderUrl: 'https://lrclib.net/api/get',
    enableLicensedLyrics: true,
};
function getDataDir() {
    const dir = node_path_1.default.join(electron_1.app.getPath('userData'), 'sonora-data');
    if (!node_fs_1.default.existsSync(dir)) {
        node_fs_1.default.mkdirSync(dir, { recursive: true });
    }
    return dir;
}
function loadSettings() {
    try {
        const file = node_path_1.default.join(getDataDir(), 'settings.json');
        if (!node_fs_1.default.existsSync(file)) {
            return { ...exports.DEFAULT_SETTINGS };
        }
        const raw = node_fs_1.default.readFileSync(file, 'utf-8');
        const parsed = JSON.parse(raw);
        return { ...exports.DEFAULT_SETTINGS, ...parsed };
    }
    catch {
        return { ...exports.DEFAULT_SETTINGS };
    }
}
function saveSettings(partial) {
    const current = loadSettings();
    const next = {
        ...current,
        ...partial,
        animationIntensity: Math.min(1.5, Math.max(0.25, partial.animationIntensity ?? current.animationIntensity)),
    };
    const file = node_path_1.default.join(getDataDir(), 'settings.json');
    node_fs_1.default.writeFileSync(file, JSON.stringify(next, null, 2), 'utf-8');
    return next;
}
function saveTokens(tokens) {
    const file = node_path_1.default.join(getDataDir(), 'spotify-tokens.bin');
    const payload = JSON.stringify(tokens);
    if (electron_1.safeStorage.isEncryptionAvailable()) {
        const encrypted = electron_1.safeStorage.encryptString(payload);
        node_fs_1.default.writeFileSync(file, encrypted);
    }
    else {
        // Fallback only if OS keyring/DPAPI is unavailable
        node_fs_1.default.writeFileSync(file, Buffer.from(payload, 'utf-8'));
    }
}
function loadTokens() {
    try {
        const file = node_path_1.default.join(getDataDir(), 'spotify-tokens.bin');
        if (!node_fs_1.default.existsSync(file))
            return null;
        const raw = node_fs_1.default.readFileSync(file);
        let jsonStr;
        if (electron_1.safeStorage.isEncryptionAvailable()) {
            jsonStr = electron_1.safeStorage.decryptString(raw);
        }
        else {
            jsonStr = raw.toString('utf-8');
        }
        return JSON.parse(jsonStr);
    }
    catch {
        return null;
    }
}
function clearTokens() {
    const file = node_path_1.default.join(getDataDir(), 'spotify-tokens.bin');
    if (node_fs_1.default.existsSync(file)) {
        node_fs_1.default.unlinkSync(file);
    }
}
