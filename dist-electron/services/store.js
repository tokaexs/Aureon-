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
    themePreset: 'auto',
    defaultVisualizer: 'universe',
    animationIntensity: 1.0,
    performanceMode: 'high',
    reducedMotion: false,
    autoHideHudInFullscreen: true,
    hideControlsInFullscreen: true,
    spanAllMonitors: false,
    metadataReactivity: 'dynamic',
    spotifyClientId: '',
    autoManageSpotify: true,
    lyricsProviderUrl: 'https://lrclib.net/api/get',
    enableLicensedLyrics: true,
    ambientLineVisibility: 'fullscreen',
    ambientLineStyle: 'hybrid',
    ambientLineThickness: 3,
    ambientLineIntensity: 1.0,
    ambientLineGlow: 0.8,
    ambientLineFlow: true,
    ambientLineColorMode: 'song',
    ambientLineFlowSpeed: 1.0,
    ambientLineBeatSync: true,
    showStartupAnimation: true,
};
let cachedSettings = null;
let cachedTokens = undefined;
let ensuredDataDir = null;
function getDataDir() {
    if (ensuredDataDir)
        return ensuredDataDir;
    const dir = node_path_1.default.join(electron_1.app.getPath('userData'), 'cleflyric-data');
    if (!node_fs_1.default.existsSync(dir)) {
        node_fs_1.default.mkdirSync(dir, { recursive: true });
    }
    ensuredDataDir = dir;
    return dir;
}
function loadSettings() {
    if (cachedSettings) {
        return { ...cachedSettings };
    }
    try {
        const file = node_path_1.default.join(getDataDir(), 'settings.json');
        if (!node_fs_1.default.existsSync(file)) {
            cachedSettings = { ...exports.DEFAULT_SETTINGS };
            return { ...cachedSettings };
        }
        const raw = node_fs_1.default.readFileSync(file, 'utf-8');
        const parsed = JSON.parse(raw);
        const normalizedDefault = parsed.defaultVisualizer === 'crt-code'
            ? 'code-ide'
            : parsed.defaultVisualizer;
        cachedSettings = {
            ...exports.DEFAULT_SETTINGS,
            ...parsed,
            defaultVisualizer: normalizedDefault ??
                exports.DEFAULT_SETTINGS.defaultVisualizer,
        };
        return { ...cachedSettings };
    }
    catch {
        cachedSettings = { ...exports.DEFAULT_SETTINGS };
        return { ...cachedSettings };
    }
}
function saveSettings(partial) {
    const current = loadSettings();
    const next = {
        ...current,
        ...partial,
        animationIntensity: Math.min(1.5, Math.max(0.25, partial.animationIntensity ?? current.animationIntensity)),
        ambientLineThickness: Math.min(24, Math.max(1, Math.round((partial.ambientLineThickness ?? current.ambientLineThickness) * 2) / 2)),
        ambientLineIntensity: Math.min(1.5, Math.max(0.25, partial.ambientLineIntensity ?? current.ambientLineIntensity)),
        ambientLineGlow: Math.min(1.5, Math.max(0, partial.ambientLineGlow ?? current.ambientLineGlow)),
        ambientLineColorMode: partial.ambientLineColorMode === 'song' ||
            partial.ambientLineColorMode === 'theme' ||
            partial.ambientLineColorMode === 'white'
            ? partial.ambientLineColorMode
            : current.ambientLineColorMode,
        ambientLineFlowSpeed: Math.min(2.5, Math.max(0.2, Math.round((partial.ambientLineFlowSpeed ?? current.ambientLineFlowSpeed) * 10) / 10)),
        ambientLineBeatSync: typeof partial.ambientLineBeatSync === 'boolean'
            ? partial.ambientLineBeatSync
            : current.ambientLineBeatSync,
        showStartupAnimation: typeof partial.showStartupAnimation === 'boolean'
            ? partial.showStartupAnimation
            : current.showStartupAnimation,
    };
    cachedSettings = next;
    const file = node_path_1.default.join(getDataDir(), 'settings.json');
    void node_fs_1.default.promises.writeFile(file, JSON.stringify(next, null, 2), 'utf-8').catch(() => {
        // Ignore transient disk write errors
    });
    return { ...next };
}
function saveTokens(tokens) {
    cachedTokens = { ...tokens };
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
    if (cachedTokens !== undefined) {
        return cachedTokens ? { ...cachedTokens } : null;
    }
    try {
        const file = node_path_1.default.join(getDataDir(), 'spotify-tokens.bin');
        if (!node_fs_1.default.existsSync(file)) {
            cachedTokens = null;
            return null;
        }
        const raw = node_fs_1.default.readFileSync(file);
        let jsonStr;
        if (electron_1.safeStorage.isEncryptionAvailable()) {
            jsonStr = electron_1.safeStorage.decryptString(raw);
        }
        else {
            jsonStr = raw.toString('utf-8');
        }
        cachedTokens = JSON.parse(jsonStr);
        return { ...cachedTokens };
    }
    catch {
        cachedTokens = null;
        return null;
    }
}
function clearTokens() {
    cachedTokens = null;
    const file = node_path_1.default.join(getDataDir(), 'spotify-tokens.bin');
    if (node_fs_1.default.existsSync(file)) {
        node_fs_1.default.unlinkSync(file);
    }
}
